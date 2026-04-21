const functions = require('firebase-functions');
const admin = require('firebase-admin');
admin.initializeApp();

const db = admin.firestore();

// Helper: Calculate distance using Haversine formula
function getDistance(lat1, lon1, lat2, lon2) {
    const R = 6371; // Radius of the earth in km
    const dLat = deg2rad(lat2 - lat1);
    const dLon = deg2rad(lon2 - lon1);
    const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(deg2rad(lat1)) * Math.cos(deg2rad(lat2)) *
        Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    const d = R * c; // Distance in km
    return d;
}

function deg2rad(deg) {
    return deg * (Math.PI / 180);
}

/**
 * Triggered when a new food listing is created.
 * Implements Enhanced Matching Formula and Route Clustering.
 */
exports.onFoodListingCreate = functions.firestore
    .document('food_listings/{listingId}')
    .onCreate(async (snap, context) => {
        const newValue = snap.data();
        const listingId = context.params.listingId;
        const donorUid = newValue.donorUid;

        // 1. Compute Urgency
        const createdTime = new Date(newValue.timestamp).getTime();
        const now = Date.now();
        const diffHours = (now - createdTime) / (1000 * 60 * 60);
        let urgencyScore = 1; // LOW
        if (diffHours > 4) urgencyScore = 3; // HIGH
        else if (diffHours > 2) urgencyScore = 2; // MEDIUM

        // 2. Fetch Donor Profile and Update Stats
        const donorRef = db.collection('users').doc(donorUid);
        const donorDoc = await donorRef.get();
        if (!donorDoc.exists) return null;
        const donorData = donorDoc.data();

        const totalUploads = (donorData.totalUploads || 0) + 1;
        const successfulDeliveries = donorData.successfulDeliveries || 0;
        const rating = donorData.rating || 0;
        const isVerified = donorData.isVerified || false;

        // 3. Recalculate Trust Score
        let trustScore = totalUploads > 0 ? (successfulDeliveries / totalUploads) * rating : 0;
        if (isVerified) trustScore += 2;
        trustScore = Math.min(5, Math.max(0, trustScore));

        // 4. Fraud Detection
        let status = 'pending';
        let trustLevel = donorData.trustLevel || 'LOW';
        const oneHourAgo = new Date(now - 3600000).toISOString();
        const recentUploadsSnap = await db.collection('food_listings')
            .where('donorUid', '==', donorUid)
            .where('timestamp', '>', oneHourAgo)
            .get();
        
        if (recentUploadsSnap.size > 5 || (totalUploads > 5 && (donorData.cancellations / totalUploads) > 0.5)) {
            status = 'under_review';
            trustLevel = 'LOW';
        }

        await donorRef.update({ totalUploads, trustScore, trustLevel });

        // 5. Enhanced Matching Logic
        if (status === 'pending') {
            const volunteersSnap = await db.collection('users')
                .where('role', '==', 'volunteer')
                .where('available', '==', true)
                .get();

            let bestVolunteer = null;
            let highestScore = -Infinity;

            const w1 = 0.4; // 1/distance
            const w2 = 0.2; // urgency
            const w4 = 0.2; // reliability
            const w5 = 0.2; // donor trust

            volunteersSnap.forEach(doc => {
                const vol = doc.data();
                if (vol.capacity >= newValue.quantity) {
                    const dist = getDistance(vol.registeredLocation.lat, vol.registeredLocation.lng, newValue.location.lat, newValue.location.lng);
                    const reliability = vol.reliability || 0.5;
                    
                    const score = w1 * (1 / (dist + 0.1)) + w2 * urgencyScore + w4 * reliability + w5 * trustScore;
                    
                    if (score > highestScore) {
                        highestScore = score;
                        bestVolunteer = doc.id;
                    }
                }
            });

            if (bestVolunteer) {
                await snap.ref.update({
                    assignedVolunteer: bestVolunteer,
                    status: 'pending', // Keep pending but assigned
                    matchingScore: highestScore
                });

                // Notify volunteer
                const volDoc = await db.collection('users').doc(bestVolunteer).get();
                if (volDoc.exists && volDoc.data().fcmToken) {
                    await admin.messaging().send({
                        notification: {
                            title: 'New Optimized Task!',
                            body: `Optimal pickup found at ${newValue.restaurantName}. Distance-based priority.`,
                        },
                        token: volDoc.data().fcmToken,
                    });
                }
            }
        }

        return snap.ref.update({
            urgency: urgencyScore === 3 ? 'HIGH' : (urgencyScore === 2 ? 'MEDIUM' : 'LOW'),
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
    });

/**
 * Scheduled function to handle fail-safe reassignment.
 * Runs every 15 minutes.
 */
exports.failSafeReassignment = functions.pubsub.schedule('every 15 minutes').onRun(async (context) => {
    const fifteenMinsAgo = new Date(Date.now() - 15 * 60 * 1000).toISOString();
    const staleListings = await db.collection('food_listings')
        .where('status', '==', 'pending')
        .where('assignedVolunteer', '!=', null)
        .where('updatedAt', '<', fifteenMinsAgo)
        .get();

    const batch = db.batch();
    staleListings.forEach(doc => {
        batch.update(doc.ref, {
            assignedVolunteer: null,
            flag: 'reassigned',
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });
    });
    return batch.commit();
});

/**
 * Triggered when a listing is delivered.
 * Updates volunteer reliability and NGO capacity.
 */
exports.onListingDelivered = functions.firestore
    .document('food_listings/{listingId}')
    .onUpdate(async (change, context) => {
        const after = change.after.data();
        const before = change.before.data();

        if (before.status !== 'delivered' && after.status === 'delivered') {
            const volUid = after.assignedVolunteer;
            if (volUid) {
                const volRef = db.collection('users').doc(volUid);
                const volDoc = await volRef.get();
                if (volDoc.exists) {
                    const data = volDoc.data();
                    const accepted = (data.acceptedTasks || 0) + 1;
                    const completed = (data.successfulDeliveries || 0) + 1;
                    const reliability = completed / accepted;
                    await volRef.update({
                        successfulDeliveries: completed,
                        acceptedTasks: accepted,
                        reliability
                    });
                }
            }
        }
    });
