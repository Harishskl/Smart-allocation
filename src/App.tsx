import React, { useState, useEffect, lazy, Suspense } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { collection, doc, getDoc, setDoc, onSnapshot, query, orderBy, where, updateDoc, getAggregateFromServer, count } from 'firebase/firestore';
import { getToken, getMessaging } from 'firebase/messaging';
import { motion, AnimatePresence } from 'motion/react';
import { Plus, User as UserIcon, Navigation, Sparkles, Package, Leaf } from 'lucide-react';

import { auth, db, googleProvider, handleFirestoreError, OperationType } from './firebase';
import { UserProfile, FoodListing, UserRole, UrgencyLevel } from './types';
import Layout from './components/Layout';
import TrackingMap from './components/TrackingMap';
import { getDistance } from './utils/geoHelpers';
import { GeminiChat } from './components/GeminiChat';

// Imported Views & Components
const AdminView = lazy(() => import('./views/AdminView').then(m => ({ default: m.AdminView })));
const DonorView = lazy(() => import('./views/DonorView').then(m => ({ default: m.DonorView })));
const VolunteerView = lazy(() => import('./views/VolunteerView').then(m => ({ default: m.VolunteerView })));
const NGOView = lazy(() => import('./views/NGOView').then(m => ({ default: m.NGOView })));
import { ProfileEditor } from './components/SharedUI/ProfileEditor';
import { ToastNotification, cn } from './components/Shared';

function LiveTrackingContainer({ listingId, initialData, currentUser, users }: { listingId: string; initialData: FoodListing; currentUser: UserProfile; users: UserProfile[] }) {
  const [listing, setListing] = useState<FoodListing>(initialData);

  useEffect(() => {
    const unsub = onSnapshot(doc(db, 'food_listings', listingId), (snapshot) => {
      if (snapshot.exists()) {
        setListing({ id: snapshot.id, ...snapshot.data() } as FoodListing);
      }
    });
    return () => unsub();
  }, [listingId]);

  let destination = currentUser.role === 'ngo' ? currentUser.registeredLocation : null;

  if (!destination) {
    const NGOs = users.filter(u => u.role === 'ngo' && u.registeredLocation);
    if (NGOs.length > 0) {
      const sortedNGOs = [...NGOs].sort((a, b) => {
        const dA = getDistance(listing.location.lat, listing.location.lng, a.registeredLocation!.lat, a.registeredLocation!.lng);
        const dB = getDistance(listing.location.lat, listing.location.lng, b.registeredLocation!.lat, b.registeredLocation!.lng);
        return dA - dB;
      });
      destination = sortedNGOs[0].registeredLocation!;
    }
  }

  return <TrackingMap listing={listing} destinationLocation={destination || undefined} />;
}

function PublicImpactCounter() {
  const [stats, setStats] = useState<{ meals: number; deliveries: number } | null>(null);

  useEffect(() => {
    // Use the app's configured Firestore instance (custom db)
    try {
      const q = query(collection(db, 'food_listings'), where('status', '==', 'delivered'));
      const unsub = onSnapshot(q, (snap) => {
        const deliveries = snap.size;
        const meals = snap.docs.reduce((acc, d) => acc + ((d.data().quantity as number) || 0), 0);
        setStats({ meals, deliveries });
      }, () => {
        // silently fail — don't show 0 if Firestore isn't ready
      });
      return () => unsub();
    } catch {
      return;
    }
  }, []);

  if (!stats || (stats.meals === 0 && stats.deliveries === 0)) return null;

  return (
    <div className="flex items-center justify-center gap-6 mt-6 flex-wrap">
      <div className="flex items-center gap-2 px-4 py-2 bg-emerald-50 border border-emerald-100 rounded-2xl">
        <Package className="w-4 h-4 text-emerald-600" />
        <span className="text-sm font-bold text-emerald-700">{stats.meals.toLocaleString()} meals saved</span>
      </div>
      <div className="flex items-center gap-2 px-4 py-2 bg-blue-50 border border-blue-100 rounded-2xl">
        <Leaf className="w-4 h-4 text-blue-600" />
        <span className="text-sm font-bold text-blue-700">{(stats.meals * 2.5).toFixed(0)} kg CO₂ diverted</span>
      </div>
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [listings, setListings] = useState<FoodListing[]>([]);
  const [notification, setNotification] = useState<{message: string, type: 'success' | 'error' | 'info'} | null>(null);

  const notify = (message: string, type: 'success' | 'error' | 'info' = 'info') => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 5000);
  };
  const [showRoleSelection, setShowRoleSelection] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [isAdminMode, setIsAdminMode] = useState(false);
  const [trackingTask, setTrackingTask] = useState<FoodListing | null>(null);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);

  const isAdmin = user?.email === 'cocidharish@gmail.com';

  useEffect(() => {
    if (isAdmin && user) {
      const initAdmin = async () => {
        try {
          const adminRef = doc(db, 'admins', user.uid);
          const adminSnap = await getDoc(adminRef);
          if (!adminSnap.exists()) {
            await setDoc(adminRef, { email: user.email, role: 'admin' });
          }
        } catch (e) {
          console.warn('Admin auto-init failed (might be permissions):', e);
        }
      };
      initAdmin();
    }
  }, [isAdmin, user]);

  useEffect(() => {
    let unsubscribeUser: (() => void) | null = null;

    const unsubscribeAuth = onAuthStateChanged(auth, async (firebaseUser) => {
      if (unsubscribeUser) {
        unsubscribeUser();
        unsubscribeUser = null;
      }

      if (firebaseUser) {
        const userRef = doc(db, 'users', firebaseUser.uid);
        unsubscribeUser = onSnapshot(userRef, (userDoc) => {
          if (userDoc.exists()) {
            const profile = userDoc.data() as UserProfile;
            setUser(profile);
            setShowRoleSelection(false); // Ensure we don't show selection if user exists.
            if (profile.role === 'volunteer' && !profile.fcmToken) {
              requestNotificationPermission(firebaseUser.uid);
            }
          } else {
            setShowRoleSelection(true);
          }
          setLoading(false);
        }, (error) => {
          handleFirestoreError(error, OperationType.GET, `users/${firebaseUser.uid}`);
          setLoading(false);
        });
      } else {
        setUser(null);
        setShowRoleSelection(false);
        setLoading(false);
      }
    });

    return () => {
      unsubscribeAuth();
      if (unsubscribeUser) unsubscribeUser();
    };
  }, []);

  const requestNotificationPermission = async (uid: string) => {
    try {
      const messaging = getMessaging();
      const permission = await Notification.requestPermission();
      if (permission === 'granted') {
        const token = await getToken(messaging, {
          vapidKey: 'YOUR_VAPID_KEY_HERE' 
        });
        if (token) {
          await updateDoc(doc(db, 'users', uid), { fcmToken: token });
        }
      }
    } catch (error) {
      console.error('Error getting notification permission:', error);
    }
  };

  useEffect(() => {
    if (!user) return;

    const usersQuery = isAdmin 
      ? collection(db, 'users')
      : query(collection(db, 'users'), where('role', '==', 'ngo'));

    const unsubUsers = onSnapshot(usersQuery, (snapshot) => {
      setAllUsers(snapshot.docs.map(doc => doc.data() as UserProfile));
    }, (error) => {
      console.warn('Silent permission error on users query:', error);
    });

    const q = query(collection(db, 'food_listings'), orderBy('timestamp', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const newListings = snapshot.docs.map(doc => {
        const data = doc.data();
        const timestamp = new Date(data.timestamp).getTime();
        const now = Date.now();
        const diffHours = (now - timestamp) / (1000 * 60 * 60);
        
        let urgency: UrgencyLevel = 'LOW';
        if (diffHours > 4) urgency = 'HIGH';
        else if (diffHours > 2) urgency = 'MEDIUM';

        return {
          id: doc.id,
          ...data,
          urgency,
        } as FoodListing;
      });
      setListings(newListings);
    }, (error) => {
      notify('Failed to sync listings. Please check your connection.', 'error');
      handleFirestoreError(error, OperationType.LIST, 'food_listings');
    });

    return () => {
      unsubUsers();
      unsubscribe();
    };
  }, [user, isAdmin]);

  const handleSignIn = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error: any) {
      console.error('Sign in error:', error);
      alert('Sign in failed: ' + (error.message || String(error)));
    }
  };

  const handleRoleSelection = async (role: UserRole) => {
    if (!auth.currentUser) return;
    
    let trustLevel: UserProfile['trustLevel'] = 'LOW';
    let isVerified = false;

    const profile: UserProfile = {
      uid: auth.currentUser.uid,
      email: auth.currentUser.email || '',
      phone: auth.currentUser.phoneNumber || '',
      role,
      name: auth.currentUser.displayName || 'Anonymous',
      trustLevel,
      trustScore: 0,
      isVerified,
      totalUploads: 0,
      successfulDeliveries: 0,
      cancellations: 0,
      reports: 0,
      rating: 5,
      reliability: 1.0,
      verificationStatus: 'none',
      acceptedTasks: 0,
      ...(role === 'volunteer' && { 
        capacity: 20, 
        vehicleType: 'bike',
        available: true
      }),
      ...(role === 'ngo' && { 
        capacity: 100, 
        currentDemand: 50, 
        ngoCapacity: 100, 
        foodPreference: 'any' 
      }),
    };

    try {
      await setDoc(doc(db, 'users', auth.currentUser.uid), profile);
      setUser(profile);
      setShowRoleSelection(false);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${auth.currentUser.uid}`);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut(auth);
    } catch (error) {
      console.error('Sign out error:', error);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-white flex flex-col items-center justify-center gap-8">
        <motion.div
           initial={{ opacity: 0.5, scale: 0.8 }}
           animate={{ opacity: 1, scale: 1 }}
           transition={{ duration: 0.8, repeat: Infinity, repeatType: 'reverse' }}
           className="w-32 h-32"
        >
          <img src="/logo.webp" alt="Loading" className="w-full h-full object-contain drop-shadow-2xl" />
        </motion.div>
        <div className="w-48 h-1.5 bg-gray-100 rounded-full overflow-hidden">
           <motion.div
             className="h-full bg-blue-600 rounded-full"
             initial={{ width: "0%", x: "-100%" }}
             animate={{ width: "50%", x: "200%" }}
             transition={{ duration: 1.5, repeat: Infinity, ease: "linear" }}
           />
        </div>
      </div>
    );
  }

  if (!user && !showRoleSelection) {
    return (
      <>
        <div className="min-h-screen bg-gray-900 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-white rounded-3xl p-8 shadow-2xl relative overflow-hidden">
            <div className="absolute top-0 right-0 w-64 h-64 bg-blue-500/10 rounded-full -translate-y-1/2 translate-x-1/2 blur-3xl" />
            <div className="relative z-10 text-center space-y-8">
              <div>
                <div className="w-20 h-20 bg-blue-600 rounded-3xl mx-auto flex items-center justify-center shadow-xl shadow-blue-200 mb-6 rotate-3">
                  <Navigation className="w-10 h-10 text-white -rotate-12" />
                </div>
                <h1 className="text-3xl font-black text-gray-900 tracking-tight">Smart Allocation</h1>
                <p className="text-gray-500 mt-2 font-medium">Urban surplus food redistributor</p>
                <div className="inline-flex items-center gap-1.5 mt-3 px-3 py-1 bg-violet-50 border border-violet-200 rounded-full">
                  <Sparkles className="w-3 h-3 text-violet-600" />
                  <span className="text-[10px] font-bold text-violet-700 uppercase tracking-wider">Powered by Gemini AI</span>
                </div>
              </div>

              {/* Live public impact counter */}
              <PublicImpactCounter />

              <button
                onClick={handleSignIn}
                className="w-full bg-white border border-gray-200 text-gray-700 py-4 rounded-xl font-bold flex items-center justify-center gap-3 hover:bg-gray-50 transition-all hover:scale-[1.02] active:scale-95 shadow-sm"
              >
                <img src="https://www.google.com/favicon.ico" alt="Google" className="w-5 h-5" />
                Continue with Google
              </button>
              <p className="text-xs text-gray-400">Addressing UN SDG Goal 2 (Zero Hunger) & Goal 12 (Responsible Consumption)</p>
            </div>
          </div>
        </div>
        {/* Chatbot available even on login page */}
        <GeminiChat />
      </>
    );
  }

  if (showRoleSelection && !user) {
    const isAdminEmail = auth.currentUser?.email === 'cocidharish@gmail.com';
    
    const roles = [
      {
        key: 'donor' as UserRole,
        emoji: '🍱',
        title: 'Food Donor',
        subtitle: 'Share surplus food with those who need it',
        description: 'Restaurants, hotels, events & businesses with surplus food',
        features: ['Post surplus food listings', 'AI-powered food analysis', 'Real-time volunteer matching', 'Impact tracking dashboard'],
        gradient: 'from-orange-500 to-amber-500',
        glow: 'shadow-orange-500/25',
        border: 'border-orange-400/30',
        hoverBorder: 'hover:border-orange-400/70',
        bg: 'from-orange-500/10 to-amber-500/5',
        badge: 'bg-orange-500/20 text-orange-300',
        notice: 'Requires admin approval to post',
      },
      {
        key: 'volunteer' as UserRole,
        emoji: '🚴',
        title: 'Volunteer Hero',
        subtitle: 'Deliver food, earn impact badges',
        description: 'Riders & drivers who connect donors with NGOs',
        features: ['Accept pickup assignments', 'GPS live tracking', 'Reliability score system', 'Impact badge rewards'],
        gradient: 'from-blue-500 to-cyan-500',
        glow: 'shadow-blue-500/25',
        border: 'border-blue-400/30',
        hoverBorder: 'hover:border-blue-400/70',
        bg: 'from-blue-500/10 to-cyan-500/5',
        badge: 'bg-blue-500/20 text-blue-300',
        notice: 'Requires admin approval to pickup',
      },
      {
        key: 'ngo' as UserRole,
        emoji: '🏛️',
        title: 'NGO Partner',
        subtitle: 'Receive food for your community',
        description: 'Registered NGOs, shelters & community organizations',
        features: ['Receive food deliveries', 'Demand prediction AI', 'Community impact reports', 'Priority food matching'],
        gradient: 'from-emerald-500 to-teal-500',
        glow: 'shadow-emerald-500/25',
        border: 'border-emerald-400/30',
        hoverBorder: 'hover:border-emerald-400/70',
        bg: 'from-emerald-500/10 to-teal-500/5',
        badge: 'bg-emerald-500/20 text-emerald-300',
        notice: 'Open access — no approval needed',
      },
    ];

    return (
      <>
        <div className="min-h-screen relative overflow-hidden flex items-center justify-center p-4 py-10"
          style={{ background: 'linear-gradient(135deg, #0f172a 0%, #1e1b4b 40%, #0f172a 70%, #042f2e 100%)' }}>

          {/* Animated background orbs */}
          <div className="absolute top-0 left-1/4 w-96 h-96 bg-blue-600/10 rounded-full blur-3xl animate-pulse pointer-events-none" />
          <div className="absolute bottom-0 right-1/4 w-96 h-96 bg-emerald-600/10 rounded-full blur-3xl animate-pulse pointer-events-none" style={{ animationDelay: '1s' }} />
          <div className="absolute top-1/2 left-0 w-72 h-72 bg-orange-600/8 rounded-full blur-3xl pointer-events-none" />

          <div className="max-w-5xl w-full relative z-10">
            {/* Header */}
            <motion.div
              initial={{ opacity: 0, y: -30 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6 }}
              className="text-center mb-10"
            >
              <div className="inline-flex items-center justify-center w-20 h-20 rounded-3xl mb-5 rotate-3"
                style={{ background: 'linear-gradient(135deg, #2563eb, #7c3aed)' }}>
                <Navigation className="w-10 h-10 text-white -rotate-12" />
              </div>
              <h1 className="text-4xl sm:text-5xl font-black text-white tracking-tight leading-tight">
                Join the Network
              </h1>
              <p className="text-blue-200/70 mt-3 text-lg font-medium">
                Choose your role in the food redistribution chain
              </p>
              <div className="flex items-center justify-center gap-2 mt-4">
                <div className="w-1.5 h-1.5 bg-emerald-400 rounded-full animate-ping" />
                <span className="text-emerald-400 text-sm font-bold">Live Platform — Real Impact</span>
              </div>
            </motion.div>

            {/* Role Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mb-8">
              {roles.map((role, i) => (
                <motion.button
                  key={role.key}
                  initial={{ opacity: 0, y: 40 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.5, delay: i * 0.12 }}
                  onClick={() => handleRoleSelection(role.key)}
                  className={`text-left p-6 rounded-3xl border ${role.border} ${role.hoverBorder} transition-all duration-300 group relative overflow-hidden`}
                  style={{
                    background: 'rgba(255,255,255,0.04)',
                    backdropFilter: 'blur(20px)',
                  }}
                  whileHover={{ scale: 1.03, y: -4 }}
                  whileTap={{ scale: 0.97 }}
                >
                  {/* Gradient background on hover */}
                  <div className={`absolute inset-0 bg-linear-to-br ${role.bg} opacity-0 group-hover:opacity-100 transition-opacity duration-300 rounded-3xl`} />

                  {/* Content */}
                  <div className="relative z-10">
                    {/* Icon */}
                    <div className={`inline-flex items-center justify-center w-16 h-16 rounded-2xl text-3xl mb-4 bg-linear-to-br ${role.gradient} shadow-2xl ${role.glow} group-hover:scale-110 transition-transform duration-300`}>
                      {role.emoji}
                    </div>

                    {/* Title */}
                    <h3 className="text-xl font-black text-white mb-1 group-hover:text-white">{role.title}</h3>
                    <p className="text-sm font-semibold text-blue-200/80 mb-1">{role.subtitle}</p>
                    <p className="text-[11px] text-blue-200/50 mb-5 leading-relaxed">{role.description}</p>

                    {/* Feature list */}
                    <ul className="space-y-2 mb-5">
                      {role.features.map(f => (
                        <li key={f} className="flex items-center gap-2 text-[12px] text-blue-100/70 font-medium">
                          <div className={`w-1.5 h-1.5 rounded-full bg-linear-to-r ${role.gradient} shrink-0`} />
                          {f}
                        </li>
                      ))}
                    </ul>

                    {/* Notice tag */}
                    <div className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${role.badge}`}>
                      <Sparkles className="w-2.5 h-2.5" />
                      {role.notice}
                    </div>

                    {/* Arrow */}
                    <div className="absolute bottom-6 right-6 text-white/20 group-hover:text-white/60 group-hover:translate-x-1 transition-all duration-200 text-2xl font-bold">
                      →
                    </div>
                  </div>
                </motion.button>
              ))}
            </div>

            {/* Trust Score Info Banner */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.5 }}
              className="bg-white/5 backdrop-blur border border-white/10 rounded-2xl p-5 mb-6 flex flex-col sm:flex-row items-start sm:items-center gap-4"
            >
              <div className="p-3 bg-violet-500/20 rounded-xl shrink-0">
                <Sparkles className="w-5 h-5 text-violet-400" />
              </div>
              <div>
                <p className="font-bold text-white text-sm">About Trust Score & Badges</p>
                <p className="text-blue-200/60 text-[12px] mt-0.5 leading-relaxed">
                  Trust scores earn you <span className="text-violet-300 font-bold">achievement badges</span> (Bronze → Silver → Gold). 
                  However, <span className="text-white font-bold">admin approval</span> is what actually unlocks posting food (Donor) and picking up food (Volunteer). 
                  NGOs have open access.
                </p>
              </div>
            </motion.div>

            {/* Admin Access */}
            {isAdminEmail && (
              <motion.button
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.7 }}
                onClick={() => handleRoleSelection('donor')}
                className="w-full p-5 text-left rounded-2xl border border-violet-400/40 hover:border-violet-400/80 transition-all group relative overflow-hidden"
                style={{ background: 'rgba(124,58,237,0.08)', backdropFilter: 'blur(12px)' }}
                whileHover={{ scale: 1.01 }}
                whileTap={{ scale: 0.98 }}
              >
                <div className="absolute top-3 right-4 text-[9px] font-black text-violet-400 uppercase tracking-widest bg-violet-500/20 px-2 py-1 rounded-full">Admin Access</div>
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 bg-violet-500/20 rounded-xl flex items-center justify-center text-2xl group-hover:scale-110 transition-transform">
                    🛡️
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-white group-hover:text-violet-300">System Admin</h3>
                    <p className="text-blue-200/60 text-sm">Full platform control — manage users, listings & approvals</p>
                  </div>
                </div>
              </motion.button>
            )}

            <p className="text-center text-blue-200/30 text-xs mt-6">
              Signed in as <span className="font-bold text-blue-200/60">{auth.currentUser?.email}</span>
            </p>
          </div>
        </div>
        <GeminiChat />
      </>
    );
  }

  return (
    <Layout user={user!} onSignOut={handleSignOut} isAdmin={isAdmin} isAdminMode={isAdminMode} onToggleAdminMode={() => setIsAdminMode(!isAdminMode)}>
      <AnimatePresence>
        {notification && (
          <ToastNotification message={notification.message} type={notification.type} onClose={() => setNotification(null)} />
        )}
      </AnimatePresence>

      <div className="flex justify-between items-center mb-8">
        <div>
          <h1 className="text-3xl font-black tracking-tight text-gray-900 capitalize">
            {isAdminMode ? 'System Override' : `${user!.role} Dashboard`}
          </h1>
          <p className="text-gray-500 mt-1">Welcome back, <span className="font-bold text-gray-700">{user?.name}</span></p>
        </div>
        
        {!isAdminMode && (
          <button 
            onClick={() => setShowProfileModal(true)}
            className="flex items-center gap-3 px-5 py-2.5 bg-white border border-gray-200 rounded-full hover:bg-gray-50 transition-colors shadow-sm"
          >
            {user?.photoURL ? (
              <img src={user.photoURL} alt="Profile" className="w-8 h-8 rounded-full border border-gray-200 object-cover" />
            ) : (
              <div className="w-8 h-8 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center">
                <UserIcon className="w-4 h-4" />
              </div>
            )}
            <span className="font-bold text-gray-700 hidden sm:block">My Profile</span>
          </button>
        )}
      </div>

      <AnimatePresence>
        {trackingTask && (
          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="fixed bottom-6 right-6 z-50 flex items-center gap-4 bg-gray-900 text-white p-4 rounded-2xl shadow-2xl"
          >
            <div className="relative">
              <div className="w-4 h-4 rounded-full bg-blue-500 animate-ping absolute" />
              <div className="w-4 h-4 rounded-full bg-blue-400 relative" />
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-gray-400">Live Mission</p>
              <p className="font-bold">{trackingTask.restaurantName}</p>
            </div>
            <button 
              onClick={() => setTrackingTask(null)}
              className="ml-4 p-2 bg-white/10 hover:bg-white/20 rounded-xl transition-colors text-xs font-bold"
            >
              Close View
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <div className={cn("transition-all duration-500", trackingTask ? "opacity-50 blur-sm pointer-events-none scale-95" : "")}>
        <Suspense fallback={
          <div className="flex justify-center items-center h-64">
            <div className="w-8 h-8 border-4 border-blue-200 border-t-blue-600 rounded-full animate-spin"></div>
          </div>
        }>
          {isAdminMode ? (
            <AdminView user={user!} listings={listings} notify={notify} />
          ) : (
            <>
              {user?.role === 'donor' && <DonorView user={user} listings={listings} users={allUsers} onTrackTask={setTrackingTask} notify={notify} />}
              {user?.role === 'volunteer' && <VolunteerView user={user} listings={listings} users={allUsers} onTrackTask={setTrackingTask} notify={notify} />}
              {user?.role === 'ngo' && <NGOView user={user} listings={listings} onTrackTask={setTrackingTask} notify={notify} />}
            </>
          )}
        </Suspense>
      </div>

      {trackingTask && (
        <div className="fixed inset-4 sm:inset-10 z-40 bg-white rounded-4xl shadow-2xl overflow-hidden border border-gray-200 flex flex-col">
          <div className="p-4 sm:p-6 border-b border-gray-100 flex justify-between items-center bg-white shrink-0">
            <div>
              <h2 className="text-xl font-bold flex items-center gap-2">
                <Navigation className="w-5 h-5 text-blue-500 animate-pulse" />
                Live Mission Tracking
              </h2>
              <p className="text-sm text-gray-500">Task #{trackingTask.id.slice(0, 8)}</p>
            </div>
            <button 
              onClick={() => setTrackingTask(null)}
              className="p-2 sm:px-4 sm:py-2 bg-gray-100 hover:bg-gray-200 text-gray-600 rounded-xl font-bold transition-colors text-sm"
            >
               Exit Tracking
            </button>
          </div>
          <div className="flex-1 min-h-0">
            <LiveTrackingContainer listingId={trackingTask.id} initialData={trackingTask} currentUser={user!} users={allUsers} />
          </div>
        </div>
      )}

      {showProfileModal && user && (
        <ProfileEditor user={user} onClose={() => setShowProfileModal(false)} />
      )}

      {/* Floating Gemini AI Chatbot */}
      <GeminiChat />
    </Layout>
  );
}
