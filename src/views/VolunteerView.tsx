import React, { useState, useEffect } from 'react';
import { updateDoc, doc } from 'firebase/firestore';
import { CheckCircle, Navigation, MapPin, AlertCircle, Clock, CheckCircle2 } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { UserProfile, FoodListing } from '../types';
import { cn, VerifiedTick } from '../components/Shared';
import MapView from '../components/MapView';
import { getDistance } from '../utils/geoHelpers';
import { ImpactDashboard } from '../components/SharedUI/ImpactDashboard';
import { UrgencyBadge, StatusBadge, CapacityIndicator } from '../components/SharedUI/Badges';

export function VolunteerView({ user, listings, users, onTrackTask, notify }: { user: UserProfile; listings: FoodListing[]; users: UserProfile[]; onTrackTask: (task: FoodListing) => void; notify: (msg: string, type?: 'success' | 'error' | 'info') => void }) {
  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');
  const [maxDistance, setMaxDistance] = useState<number>(50); // Default 50km so listings always show
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(user.registeredLocation || null);

  useEffect(() => {
    const watchId = navigator.geolocation.watchPosition(
      (pos) => setUserLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      (err) => {
        console.warn('Geolocation watch failed:', err);
        if (user.registeredLocation) setUserLocation(user.registeredLocation);
      },
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 10000 }
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, [user.registeredLocation]);

  useEffect(() => {
    // Only stream location if there's an active picking task
    const activeTask = listings.find(l => l.status === 'picked' && l.assignedVolunteer === user.uid);
    if (!activeTask || !userLocation) return;

    const interval = setInterval(async () => {
      try {
        await updateDoc(doc(db, 'food_listings', activeTask.id), {
          currentLocation: userLocation,
          lastUpdated: new Date().toISOString()
        });
      } catch (e) {
        console.error('Failed to update live location:', e);
      }
    }, 5000);

    return () => clearInterval(interval);
  }, [user.uid, userLocation, listings]);

  const filteredListings = listings
    .filter(l => {
      // Only show pending tasks or the volunteer's own active task
      const isAvailable = l.status === 'pending' || (l.status === 'picked' && l.assignedVolunteer === user.uid);
      if (!isAvailable) return false;

      // Skip under_review listings (not safe to show)
      if (l.status === 'under_review') return false;

      // Capacity Check — skip if volunteer can't carry this quantity
      if (user.capacity && l.quantity > user.capacity) return false;

      // Distance filter — only if we have both location and listing coordinates
      if (userLocation && l.location) {
        const distance = getDistance(userLocation.lat, userLocation.lng, l.location.lat, l.location.lng) / 1000;
        return distance <= maxDistance;
      }

      // No GPS? Show all listings so volunteer is never stuck with empty screen
      return true;
    })
    .sort((a, b) => {
      // Own active tasks always first
      if (a.status === 'picked' && a.assignedVolunteer === user.uid) return -1;
      if (b.status === 'picked' && b.assignedVolunteer === user.uid) return 1;

      const urgencyRank = { HIGH: 3, MEDIUM: 2, LOW: 1 };
      const aUrg = urgencyRank[a.urgency] || 0;
      const bUrg = urgencyRank[b.urgency] || 0;
      if (aUrg !== bUrg) return bUrg - aUrg;

      if (userLocation && a.location && b.location) {
        const distA = getDistance(userLocation.lat, userLocation.lng, a.location.lat, a.location.lng);
        const distB = getDistance(userLocation.lat, userLocation.lng, b.location.lat, b.location.lng);
        return distA - distB;
      }
      return 0;
    });

  const handleAcceptTask = async (listingId: string) => {
    // Admin must approve this volunteer before they can pick up food
    if (!user.isApproved) {
      notify('Admin approval required to accept tasks. Please wait for an admin to approve your account.', 'error');
      return;
    }
    try {
      const defaultETA = new Date(Date.now() + 30 * 60000).toISOString();
      await updateDoc(doc(db, 'food_listings', listingId), {
        status: 'picked',
        assignedVolunteer: user.uid,
        estimatedArrival: defaultETA
      });
      await updateDoc(doc(db, 'users', user.uid), {
        acceptedTasks: (user.acceptedTasks || 0) + 1
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `food_listings/${listingId}`);
    }
  };

  const handleUpdateETA = async (listingId: string, eta: string) => {
    try {
      await updateDoc(doc(db, 'food_listings', listingId), {
        estimatedArrival: eta
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `food_listings/${listingId}`);
    }
  };

  const handleMarkDelivered = async (listingId: string) => {
    try {
      const pkgEl = document.getElementById(`pkg-${listingId}`) as HTMLInputElement;

      await updateDoc(doc(db, 'food_listings', listingId), {
        status: 'delivered',
        packagingIntact: pkgEl?.checked || false,
      });
      
      const newReliability = Math.min(1.0, (user.reliability || 1.0) + 0.05);
      await updateDoc(doc(db, 'users', user.uid), {
        successfulDeliveries: (user.successfulDeliveries || 0) + 1,
        reliability: newReliability
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `food_listings/${listingId}`);
    }
  };

  const handleResetTask = async (listingId: string) => {
    try {
      await updateDoc(doc(db, 'food_listings', listingId), {
        status: 'pending',
        assignedVolunteer: null,
        estimatedArrival: null
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `food_listings/${listingId}`);
    }
  };

  const toggleAvailability = async () => {
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        available: !user.available,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}`);
    }
  };

  return (
    <div className="space-y-8">
      <ImpactDashboard user={user} />
      
      <div className="flex flex-col sm:items-center sm:flex-row justify-between bg-white p-6 rounded-3xl border border-gray-100 shadow-sm gap-4">
        <div className="flex items-center gap-4">
          <div className={cn(
            "w-12 h-12 rounded-full flex items-center justify-center transition-colors",
            user.available ? "bg-emerald-100 text-emerald-600" : "bg-gray-100 text-gray-400"
          )}>
            <CheckCircle className="w-6 h-6" />
          </div>
          <div>
            <h3 className="font-bold text-gray-900">Your Status</h3>
            <p className="text-sm text-gray-500">{user.available ? 'Ready for pickups' : 'Currently offline'}</p>
          </div>
        </div>
        <button 
          onClick={toggleAvailability}
          className={cn(
            "px-6 py-2 rounded-xl font-bold transition-all shadow-sm active:scale-95",
            user.available 
              ? "bg-red-50 text-red-600 hover:bg-red-100" 
              : "bg-emerald-600 text-white hover:bg-emerald-700"
          )}
        >
          {user.available ? 'Go Offline' : 'Go Online'}
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white p-6 rounded-3xl border border-gray-100 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-bold text-gray-900">Vehicle & Capacity</h3>
            <span className="px-2 py-1 bg-blue-50 text-blue-600 rounded-lg text-[10px] font-bold uppercase tracking-wider">
              {user.vehicleType || 'bike'}
            </span>
          </div>
          <CapacityIndicator current={0} max={user.capacity || 20} label="Current Load" />
        </div>
        <div className="bg-white p-6 rounded-3xl border border-gray-100 shadow-sm">
          <h3 className="font-bold text-gray-900 mb-4">Reliability Score</h3>
          <div className="flex items-end gap-2">
            <span className="text-3xl font-black text-gray-900">{Math.round((user.reliability || 1.0) * 100)}%</span>
            <span className="text-xs text-gray-400 mb-1">Based on {user.successfulDeliveries} deliveries</span>
          </div>
          <div className="mt-2 h-1.5 bg-gray-100 rounded-full overflow-hidden">
            <div className="h-full bg-emerald-500" style={{ width: `${(user.reliability || 1.0) * 100}%` }} />
          </div>
        </div>
        <div className="bg-white p-6 rounded-3xl border border-gray-100 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-bold text-gray-900">Identity Status</h3>
            {user.verificationStatus === 'approved' ? (
              <span className="flex items-center gap-1 text-[10px] text-emerald-600 font-bold uppercase">
                <VerifiedTick /> Verified
              </span>
            ) : (
              <span className={cn(
                "px-2 py-1 rounded-lg text-[10px] font-bold uppercase",
                user.verificationStatus === 'pending' ? "bg-orange-50 text-orange-600" : "bg-red-50 text-red-600"
              )}>
                {Math.round(((user.photoURL ? 1 : 0) + (user.drivingLicenseUrl ? 1 : 0) + (user.vehicleNumber ? 1 : 0) + (user.phone ? 1 : 0) + (user.address ? 1 : 0))/5 * 100)}% Complete
              </span>
            )}
          </div>
          <div className="mb-4 h-1.5 bg-gray-50 rounded-full overflow-hidden">
            <motion.div 
              initial={{ width: 0 }}
              animate={{ width: `${((user.photoURL ? 1 : 0) + (user.drivingLicenseUrl ? 1 : 0) + (user.vehicleNumber ? 1 : 0) + (user.phone ? 1 : 0) + (user.address ? 1 : 0))/5 * 100}%` }}
              className={cn(
                "h-full rounded-full transition-colors",
                user.verificationStatus === 'approved' ? "bg-emerald-500" : "bg-orange-400"
              )}
            />
          </div>
          {user.verificationStatus !== 'approved' ? (
            <div className="p-3 bg-red-50 rounded-2xl border border-red-100">
              <p className="text-[10px] text-red-600 font-bold leading-relaxed">
                {user.verificationStatus === 'none' 
                  ? 'Update your profile with a license photo to enable task pickups.'
                  : 'Document verification in progress. Access restricted.'}
              </p>
            </div>
          ) : (
            <div className="p-3 bg-emerald-50 rounded-2xl border border-emerald-100 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <p className="text-[10px] text-emerald-600 font-bold tracking-tight">Access Unlocked: Delivery Authorization Active</p>
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">Available Tasks</h2>
          <p className="text-sm text-gray-500">Find surplus food near you</p>
        </div>
        
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex bg-gray-100 p-1 rounded-xl">
            <button 
              onClick={() => setViewMode('list')}
              className={cn("px-4 py-2 rounded-lg text-sm font-bold transition-all", viewMode === 'list' ? "bg-white shadow-sm text-blue-600" : "text-gray-500")}
            >
              List
            </button>
            <button 
              onClick={() => setViewMode('map')}
              className={cn("px-4 py-2 rounded-lg text-sm font-bold transition-all", viewMode === 'map' ? "bg-white shadow-sm text-blue-600" : "text-gray-500")}
            >
              Map
            </button>
          </div>

          <select 
            value={maxDistance}
            onChange={(e) => setMaxDistance(Number(e.target.value))}
            className="bg-white border border-gray-200 px-4 py-2 rounded-xl text-sm font-bold outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value={5}>5 km</option>
            <option value={10}>10 km</option>
            <option value={20}>20 km</option>
            <option value={50}>50 km</option>
          </select>

          <div className="flex items-center gap-2 text-sm text-emerald-600 bg-emerald-50 px-3 py-1 rounded-full font-medium">
            <div className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse" />
            Real-time
          </div>
        </div>
      </div>

      {viewMode === 'map' ? (
        <MapView 
          listings={filteredListings.filter(l => l.status === 'pending')} 
          userLocation={userLocation}
          onSelectListing={(id) => {
            const el = document.getElementById(`task-${id}`);
            if (el) el.scrollIntoView({ behavior: 'smooth' });
          }}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          <AnimatePresence>
          {filteredListings.map((task) => (
            <motion.div
              key={task.id}
              id={`task-${task.id}`}
              layout
              className="bg-white rounded-3xl shadow-sm border border-gray-100 overflow-hidden flex flex-col"
            >
            {task.imageUrl && (
              <div className="h-48 w-full overflow-hidden relative">
                <img src={task.imageUrl} alt="Food" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                {task.status === 'under_review' && (
                  <div className="absolute inset-0 bg-black/60 flex items-center justify-center p-4 text-center">
                    <div className="text-white space-y-2">
                      <AlertCircle className="w-8 h-8 mx-auto text-orange-400" />
                      <p className="text-xs font-bold uppercase tracking-wider">Under Review</p>
                      <p className="text-[10px] opacity-80">This listing is being verified for safety.</p>
                    </div>
                  </div>
                )}
              </div>
            )}
            <div className="p-6 flex-1">
              <div className="flex justify-between items-start mb-4">
                <div>
                  <h3 className="text-lg font-bold text-gray-900">{task.restaurantName}</h3>
                  <div className="flex items-center gap-1 text-gray-400 text-xs mt-1">
                    <MapPin className="w-3 h-3" />
                    <span>
                      {userLocation && task.location
                        ? `${(getDistance(userLocation.lat, userLocation.lng, task.location.lat, task.location.lng) / 1000).toFixed(1)} km away`
                        : 'Location unknown'}
                    </span>
                  </div>
                </div>
                <UrgencyBadge level={task.urgency} />
              </div>

              <div className="grid grid-cols-2 gap-4 mb-6">
                <div className="bg-gray-50 p-3 rounded-2xl">
                  <span className="text-[10px] uppercase tracking-wider font-bold text-gray-400 block mb-1">Quantity</span>
                  <span className="text-sm font-bold text-gray-700">{task.quantity} servings</span>
                </div>
                <div className="bg-gray-50 p-3 rounded-2xl">
                  <span className="text-[10px] uppercase tracking-wider font-bold text-gray-400 block mb-1">Type</span>
                  <span className="text-sm font-bold text-gray-700 capitalize">{task.foodType}</span>
                </div>
              </div>

              <div className="flex flex-col gap-2 text-sm text-gray-500">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4" />
                  <span>Posted {new Date(task.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                </div>
                {task.estimatedArrival && task.status === 'picked' && (
                  <div className="flex items-center gap-2 text-blue-600 font-medium">
                    <Navigation className="w-4 h-4 animate-pulse" />
                    <span>ETA: {new Date(task.estimatedArrival).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                  </div>
                )}
              </div>
            </div>

            <div className="p-4 bg-gray-50 border-t border-gray-100 flex flex-col gap-3">
              {task.status === 'picked' && (
                <div className="flex flex-col gap-2">
                  <div className="flex items-center gap-2">
                    <input 
                      type="time" 
                      className="flex-1 px-3 py-2 bg-white border border-gray-200 rounded-lg text-xs font-bold outline-none focus:ring-2 focus:ring-blue-500"
                      onChange={(e) => {
                        if (!e.target.value) return;
                        const [hours, minutes] = e.target.value.split(':');
                        const date = new Date();
                        date.setHours(parseInt(hours), parseInt(minutes));
                        handleUpdateETA(task.id, date.toISOString());
                      }}
                    />
                    <span className="text-[10px] font-bold text-gray-400 uppercase">Update ETA</span>
                  </div>
                  <button 
                    onClick={() => handleResetTask(task.id)}
                    className="w-full text-[10px] font-bold text-gray-400 uppercase tracking-widest hover:text-red-500 transition-colors"
                  >
                    Cannot Finish? Reset Task
                  </button>
                </div>
              )}
              {task.status === 'picked' && (
                <button
                  onClick={() => onTrackTask(task)}
                  className="w-full bg-blue-50 text-blue-600 py-3 rounded-xl font-bold hover:bg-blue-100 transition-all flex items-center justify-center gap-2"
                >
                  <MapPin className="w-4 h-4" />
                  Live Map Tracking
                </button>
              )}
              {task.status === 'picked' && (
                <div className="bg-white p-4 rounded-xl border border-gray-100 mb-2 space-y-3">
                  <h4 className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">Delivery Safety Checklist</h4>
                  <label className="flex items-center gap-3 cursor-pointer">
                    <input 
                      type="checkbox" 
                      id={`pkg-${task.id}`}
                      className="w-4 h-4 rounded text-emerald-500 focus:ring-emerald-500" 
                      onChange={(e) => {
                        const el = document.getElementById(`pkg-${task.id}`) as HTMLInputElement;
                        const btn = document.getElementById(`btn-${task.id}`) as HTMLButtonElement;
                        if (btn) btn.disabled = !el.checked;
                      }}
                    />
                    <span className="text-sm font-medium text-gray-700">Food packaging is fully sealed and intact</span>
                  </label>
                </div>
              )}
              {task.status === 'pending' ? (
                <button
                  onClick={() => handleAcceptTask(task.id)}
                  className="w-full bg-gray-900 text-white py-3 rounded-xl font-bold hover:bg-gray-800 transition-all flex items-center justify-center gap-2"
                >
                  <Navigation className="w-4 h-4" />
                  Accept & Pick Up
                </button>
              ) : (
                <button
                  id={`btn-${task.id}`}
                  disabled={task.status === 'picked'} 
                  onClick={() => handleMarkDelivered(task.id)}
                  className="w-full bg-emerald-600 text-white py-3 rounded-xl font-bold hover:bg-emerald-700 transition-all flex items-center justify-center gap-2 disabled:bg-gray-200 disabled:text-gray-400"
                >
                  <CheckCircle className="w-4 h-4" />
                  Mark Delivered
                </button>
              )}
            </div>
          </motion.div>
          ))}
          </AnimatePresence>
        </div>
      )}
      {filteredListings.length === 0 && viewMode === 'list' && (
        <div className="col-span-full py-20 text-center space-y-4 pt-10">
          <div className="p-4 bg-gray-100 rounded-full w-fit mx-auto">
            <CheckCircle2 className="w-12 h-12 text-gray-400" />
          </div>
          <p className="text-gray-500 font-medium">No tasks found within {maxDistance}km. Try increasing the range!</p>
        </div>
      )}
    </div>
  );
}
