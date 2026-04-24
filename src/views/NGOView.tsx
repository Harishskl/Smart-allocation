import React, { useState, useEffect } from 'react';
import { updateDoc, doc, getDoc } from 'firebase/firestore';
import { TrendingUp, TrendingDown, Package, Navigation, Sparkles, Loader2 } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { UserProfile, FoodListing, ListingStatus, UrgencyLevel } from '../types';
import { cn } from '../components/Shared';
import MapView from '../components/MapView';
import { getDistance } from '../utils/geoHelpers';
import { StatusBadge, UrgencyBadge, CapacityIndicator } from '../components/SharedUI/Badges';
import { getNgoDemandPrediction } from '../utils/geminiHelpers';

type NotifyFn = (msg: string, type?: 'success' | 'error' | 'info') => void;

interface AiPrediction {
  prediction: string;
  advice: string;
  urgency: 'low' | 'medium' | 'high';
}

export function NGOView({ user, listings, onTrackTask, notify }: { user: UserProfile; listings: FoodListing[]; onTrackTask: (task: FoodListing) => void; notify: NotifyFn }) {
  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');
  const [dashboardMode, setDashboardMode] = useState<'monitoring' | 'deliveries'>('monitoring');
  const [maxDistance, setMaxDistance] = useState<number>(10);
  const [statusFilter, setStatusFilter] = useState<ListingStatus | 'all'>('all');
  const [urgencyFilter, setUrgencyFilter] = useState<UrgencyLevel | 'all'>('all');
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(user.registeredLocation || null);
  const [currentDemand, setCurrentDemand] = useState(user.currentDemand || 50);
  const [isUpdatingDemand, setIsUpdatingDemand] = useState(false);
  const [aiPrediction, setAiPrediction] = useState<AiPrediction | null>(null);
  const [predictionLoading, setPredictionLoading] = useState(false);

  const handleUpdateDemand = async () => {
    setIsUpdatingDemand(true);
    try {
      await updateDoc(doc(db, 'users', user.uid), { currentDemand });
      notify('Demand updated successfully!', 'success');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}`);
    } finally {
      setIsUpdatingDemand(false);
    }
  };

  // Load Gemini demand prediction
  useEffect(() => {
    const loadPrediction = async () => {
      setPredictionLoading(true);
      try {
        const deliveredToday = listings.filter(l => l.status === 'delivered').length;
        const pendingServings = listings
          .filter(l => l.status === 'pending' || l.status === 'picked')
          .reduce((acc, l) => acc + l.quantity, 0);
        const result = await getNgoDemandPrediction({
          currentDemand: user.currentDemand || 50,
          capacity: user.ngoCapacity || 500,
          deliveredListings: deliveredToday,
          pendingServings,
        });
        setAiPrediction(result);
      } catch (e) {
        console.error('Prediction failed:', e);
      } finally {
        setPredictionLoading(false);
      }
    };
    loadPrediction();
  }, [listings.length]);

  const handleFeedback = async (listingId: string, mealsServed: number, leftover: number) => {
    try {
      const listing = listings.find(l => l.id === listingId);
      if (!listing) return;

      await updateDoc(doc(db, 'food_listings', listingId), {
        feedback: { mealsServed, leftover },
      });

      // Automated Reliability & Trust Adjustments
      if (listing.assignedVolunteer) {
        const volRef = doc(db, 'users', listing.assignedVolunteer);
        const volSnap = await getDoc(volRef);
        if (volSnap.exists()) {
          const volData = volSnap.data();
          const penalty = leftover > 5 ? 0.05 : 0; // Penalty if lots of food wasted
          await updateDoc(volRef, {
            reliability: Math.max(0, (volData.reliability || 1.0) - penalty)
          });
        }
      }

      // Update Donor Trust
      const donorRef = doc(db, 'users', listing.donorUid);
      const donorSnap = await getDoc(donorRef);
      if (donorSnap.exists()) {
        const donorData = donorSnap.data();
        const scoreInc = mealsServed > 0 ? 5 : -10; // Positive for meals served, negative for false listings
        const newScore = (donorData.trustScore || 0) + scoreInc;
        let newLevel = donorData.trustLevel;
        if (newScore > 100) newLevel = 'HIGH';
        else if (newScore < 0) newLevel = 'LOW';
        
        await updateDoc(donorRef, {
          trustScore: newScore,
          trustLevel: newLevel
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `food_listings/${listingId}`);
    }
  };

  useEffect(() => {
    navigator.geolocation.getCurrentPosition(
      (pos) => setUserLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      (err) => {
        console.warn('Geolocation failed, using registered location:', err);
        if (user.registeredLocation) setUserLocation(user.registeredLocation);
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 }
    );
  }, [user.registeredLocation]);

  const monitoringListings = listings.filter(l => {
    if (l.status !== 'pending' && l.status !== 'picked') return false;
    if (statusFilter !== 'all' && l.status !== statusFilter) return false;
    if (urgencyFilter !== 'all' && l.urgency !== urgencyFilter) return false;
    if (userLocation && l.location) {
      const distance = getDistance(userLocation.lat, userLocation.lng, l.location.lat, l.location.lng) / 1000;
      return distance <= maxDistance;
    }
    return true;
  });

  const deliveredListings = listings.filter(l => l.status === 'delivered');

  const filteredListings = (dashboardMode === 'monitoring' ? monitoringListings : deliveredListings).filter(l => {
    if (userLocation && l.location) {
      const distance = getDistance(userLocation.lat, userLocation.lng, l.location.lat, l.location.lng) / 1000;
      return distance <= maxDistance;
    }
    return true;
  });

  const totalServings = filteredListings.reduce((acc, curr) => acc + curr.quantity, 0);

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">
            {dashboardMode === 'monitoring' ? 'Monitoring Dashboard' : 'Food Deliveries'}
          </h2>
          <p className="text-sm text-gray-500">
            {dashboardMode === 'monitoring' ? 'Real-time progress of all food redistribution tasks' : 'Track and receive food for your community'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex bg-gray-100 p-1 rounded-xl">
            <button 
              onClick={() => setDashboardMode('monitoring')}
              className={cn("px-4 py-2 rounded-lg text-sm font-bold transition-all", dashboardMode === 'monitoring' ? "bg-white shadow-sm text-blue-600" : "text-gray-500")}
            >
              Monitor
            </button>
            <button 
              onClick={() => setDashboardMode('deliveries')}
              className={cn("px-4 py-2 rounded-lg text-sm font-bold transition-all", dashboardMode === 'deliveries' ? "bg-white shadow-sm text-blue-600" : "text-gray-500")}
            >
              History
            </button>
          </div>

          {dashboardMode === 'monitoring' && (
            <div className="flex gap-2">
              <select 
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as ListingStatus | 'all')}
                className="bg-white border border-gray-200 px-3 py-2 rounded-xl text-xs font-bold outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="all">All Status</option>
                <option value="pending">Pending</option>
                <option value="picked">Picked</option>
              </select>
              <select 
                value={urgencyFilter}
                onChange={(e) => setUrgencyFilter(e.target.value as UrgencyLevel | 'all')}
                className="bg-white border border-gray-200 px-3 py-2 rounded-xl text-xs font-bold outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="all">All Urgency</option>
                <option value="HIGH">High</option>
                <option value="MEDIUM">Medium</option>
                <option value="LOW">Low</option>
              </select>
            </div>
          )}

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
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white p-6 rounded-3xl border border-gray-100 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-bold text-gray-900">Current Demand</h3>
            <button 
              onClick={handleUpdateDemand}
              disabled={isUpdatingDemand}
              className="text-[10px] font-bold text-blue-600 uppercase tracking-wider hover:underline"
            >
              {isUpdatingDemand ? 'Saving...' : 'Update'}
            </button>
          </div>
          <div className="space-y-4">
            <input 
              type="range" 
              min="0" 
              max={user.ngoCapacity || 500} 
              value={currentDemand}
              onChange={(e) => setCurrentDemand(parseInt(e.target.value) || 0)}
              className="w-full h-2 bg-gray-100 rounded-lg appearance-none cursor-pointer accent-blue-600"
            />
            <div className="flex justify-between text-sm font-bold text-gray-900">
              <span>{currentDemand} servings</span>
              <span className="text-gray-400">Max: {user.ngoCapacity || 500}</span>
            </div>
          </div>
        </div>
        
        <div className="bg-white p-6 rounded-3xl border border-gray-100 shadow-sm">
          <h3 className="font-bold text-gray-900 mb-4">Capacity Status</h3>
          <CapacityIndicator current={totalServings} max={user.ngoCapacity || 500} label="Daily Intake" />
        </div>

        <div className="bg-white p-6 rounded-3xl border border-gray-100 shadow-sm">
          <h3 className="font-bold text-gray-900 mb-1">Demand Prediction</h3>
          <p className="text-[10px] font-bold text-violet-600 uppercase tracking-wider mb-4">Powered by Gemini AI</p>
          {predictionLoading ? (
            <div className="flex items-center gap-3 p-3 bg-gray-50 rounded-2xl border border-gray-100 animate-pulse">
              <Sparkles className="w-5 h-5 text-violet-400" />
              <p className="text-xs text-gray-400 font-bold">Gemini predicting...</p>
            </div>
          ) : aiPrediction ? (
            <div className="space-y-3">
              <div className={cn(
                "flex items-start gap-3 p-3 rounded-2xl border",
                aiPrediction.urgency === 'high' ? 'bg-red-50 border-red-100' :
                aiPrediction.urgency === 'medium' ? 'bg-amber-50 border-amber-100' :
                'bg-emerald-50 border-emerald-100'
              )}>
                {aiPrediction.urgency === 'high' ? (
                  <TrendingUp className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                ) : aiPrediction.urgency === 'low' ? (
                  <TrendingDown className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <Sparkles className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                )}
                <div>
                  <p className={cn(
                    "text-xs font-bold uppercase tracking-wide",
                    aiPrediction.urgency === 'high' ? 'text-red-800' :
                    aiPrediction.urgency === 'medium' ? 'text-amber-800' : 'text-emerald-800'
                  )}>AI Forecast</p>
                  <p className={cn(
                    "text-[11px] mt-0.5",
                    aiPrediction.urgency === 'high' ? 'text-red-700' :
                    aiPrediction.urgency === 'medium' ? 'text-amber-700' : 'text-emerald-700'
                  )}>{aiPrediction.prediction}</p>
                </div>
              </div>
              <div className="flex items-start gap-2 p-3 bg-blue-50 border border-blue-100 rounded-2xl">
                <Sparkles className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                <p className="text-[11px] text-blue-700">{aiPrediction.advice}</p>
              </div>
            </div>
          ) : (
            <p className="text-sm text-gray-400">Could not load prediction.</p>
          )}
        </div>
      </div>

      {viewMode === 'map' ? (
        <MapView 
          listings={filteredListings} 
          userLocation={userLocation}
        />
      ) : (
        <div className="bg-white rounded-3xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="p-6 border-b border-gray-50 flex items-center justify-between">
            <h2 className="text-xl font-bold text-gray-900">
              {dashboardMode === 'monitoring' ? 'Task Monitoring' : 'Recent Deliveries'}
            </h2>
          </div>
          <div className="divide-y divide-gray-50">
            {filteredListings.map((listing) => (
              <div key={listing.id} className="p-6 flex items-center justify-between hover:bg-gray-50 transition-colors">
                <div className="flex items-center gap-4">
                  {listing.imageUrl ? (
                    <img src={listing.imageUrl} className="w-24 h-24 rounded-2xl object-cover shadow-sm border border-gray-100" alt="Food" referrerPolicy="no-referrer" />
                  ) : (
                    <div className="w-24 h-24 bg-emerald-50 text-emerald-600 rounded-2xl flex items-center justify-center">
                      <Package className="w-8 h-8" />
                    </div>
                  )}
                  <div>
                    <h4 className="font-bold text-gray-900">{listing.restaurantName}</h4>
                    <p className="text-sm text-gray-500">{listing.quantity} servings • {listing.foodType}</p>
                    {listing.estimatedArrival && listing.status === 'picked' && (
                      <div className="flex items-center gap-1.5 mt-1">
                        <Navigation className="w-3 h-3 text-blue-500 animate-pulse" />
                        <span className="text-[10px] font-bold text-blue-600 uppercase">
                          ETA: {new Date(listing.estimatedArrival).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                    )}
                    {listing.feedback ? (
                      <p className="text-[10px] text-emerald-600 font-bold mt-1">
                        Feedback: {listing.feedback.mealsServed} served, {listing.feedback.leftover} left
                      </p>
                    ) : (
                      <div className="mt-2 flex gap-2">
                        {listing.status === 'delivered' && (
                          <button 
                            onClick={() => handleFeedback(listing.id, listing.quantity, 0)}
                            className="text-[10px] font-bold text-blue-600 bg-blue-50 px-2 py-1 rounded-lg"
                          >
                            Submit Feedback
                          </button>
                        )}
                        <UrgencyBadge level={listing.urgency} />
                      </div>
                    )}
                  </div>
                </div>
                <div className="text-right space-y-2 flex flex-col items-end">
                  <div className="flex items-center gap-2">
                    {listing.status === 'picked' && (
                      <button 
                        onClick={() => onTrackTask(listing)}
                        className="p-2 bg-blue-50 text-blue-600 rounded-xl hover:bg-blue-100 transition-colors"
                        title="Track Volunteer"
                      >
                        <Navigation className="w-4 h-4 animate-pulse" />
                      </button>
                    )}
                    <StatusBadge status={listing.status} />
                  </div>
                  <p className="text-xs text-gray-400">{new Date(listing.timestamp).toLocaleDateString()}</p>
                </div>
              </div>
            ))}
            {filteredListings.length === 0 && (
              <div className="p-12 text-center text-gray-400">
                {dashboardMode === 'monitoring' ? 'No active tasks found' : 'No deliveries found'} within {maxDistance}km.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
