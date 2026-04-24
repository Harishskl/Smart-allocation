import React, { useState, useEffect } from 'react';
import { collection, doc, updateDoc, addDoc } from 'firebase/firestore';
import { Plus, Camera, AlertCircle, Package, Clock, Edit, Trash2, MapPin, Navigation, User as UserIcon, List, Sparkles, Loader2 } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { UserProfile, FoodListing, FoodType, UrgencyLevel, ListingStatus } from '../types';
import { getDistance } from '../utils/geoHelpers';
import { compressImage, fileToBase64 } from '../utils/imageHelpers';
import { analyzeFoodImage, getDonorSuggestions } from '../utils/geminiHelpers';
import { ImpactDashboard } from '../components/SharedUI/ImpactDashboard';
import { UrgencyBadge, StatusBadge } from '../components/SharedUI/Badges';

type NotifyFn = (msg: string, type?: 'success' | 'error' | 'info') => void;

interface AiAnalysis {
  description: string;
  estimatedQuantity: number;
  foodType: 'veg' | 'non-veg';
  shelfLifeHours: number;
  safetyNotes: string;
}

interface SmartSuggestions {
  wasteAlert: string;
  optimalNgo: string;
  bestPickupTime: string;
}

export function DonorView({ user, listings, users, onTrackTask, notify }: {
  user: UserProfile;
  listings: FoodListing[];
  users: UserProfile[];
  onTrackTask: (task: FoodListing) => void;
  notify: NotifyFn;
}) {
  const myListings = listings.filter(l => l.donorUid === user.uid && l.status !== 'canceled');

  const [restaurantName, setRestaurantName] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [foodType, setFoodType] = useState<FoodType>('veg');
  const [urgency, setUrgency] = useState<UrgencyLevel>('MEDIUM');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);

  // AI state
  const [aiAnalysis, setAiAnalysis] = useState<AiAnalysis | null>(null);
  const [aiAnalyzing, setAiAnalyzing] = useState(false);
  const [suggestions, setSuggestions] = useState<SmartSuggestions | null>(null);
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);

  useEffect(() => {
    if (!imageFile) {
      setImagePreview(null);
      setAiAnalysis(null);
      return;
    }
    const objectUrl = URL.createObjectURL(imageFile);
    setImagePreview(objectUrl);

    // Auto-analyze image with Gemini
    const analyzeImage = async () => {
      setAiAnalyzing(true);
      try {
        const base64 = await fileToBase64(imageFile);
        const mimeType = imageFile.type as string;
        const result = await analyzeFoodImage(base64, mimeType);
        setAiAnalysis(result);
        // Auto-fill form fields from AI
        if (result.estimatedQuantity > 0) setQuantity(result.estimatedQuantity);
        if (result.foodType) setFoodType(result.foodType);
        // Set urgency based on shelf life
        if (result.shelfLifeHours <= 2) setUrgency('HIGH');
        else if (result.shelfLifeHours <= 5) setUrgency('MEDIUM');
        else setUrgency('LOW');
        notify('✨ Gemini analyzed your food photo!', 'success');
      } catch (e) {
        console.error('AI analysis failed:', e);
      } finally {
        setAiAnalyzing(false);
      }
    };
    analyzeImage();
    return () => URL.revokeObjectURL(objectUrl);
  }, [imageFile]);

  // Load smart suggestions when view mounts
  useEffect(() => {
    const loadSuggestions = async () => {
      setSuggestionsLoading(true);
      try {
        const nearestNgo = [...users]
          .filter(u => u.role === 'ngo' && u.registeredLocation && user.registeredLocation)
          .sort((a, b) => {
            if (!user.registeredLocation) return 0;
            const dA = getDistance(user.registeredLocation.lat, user.registeredLocation.lng, a.registeredLocation!.lat, a.registeredLocation!.lng);
            const dB = getDistance(user.registeredLocation.lat, user.registeredLocation.lng, b.registeredLocation!.lat, b.registeredLocation!.lng);
            return dA - dB;
          })[0];

        const result = await getDonorSuggestions({
          totalUploads: user.totalUploads || 0,
          successfulDeliveries: user.successfulDeliveries || 0,
          cancellations: user.cancellations || 0,
          foodType,
          nearestNgoName: nearestNgo?.name,
          nearestNgoDistance: nearestNgo && user.registeredLocation
            ? getDistance(user.registeredLocation.lat, user.registeredLocation.lng, nearestNgo.registeredLocation!.lat, nearestNgo.registeredLocation!.lng) / 1000
            : undefined,
          ngoFoodPreference: nearestNgo?.foodPreference as string | undefined,
        });
        setSuggestions(result);
      } catch (e) {
        console.error('Suggestions load failed:', e);
      } finally {
        setSuggestionsLoading(false);
      }
    };
    loadSuggestions();
  }, []);

  const [submittingStatus, setSubmittingStatus] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (user.trustLevel === 'BLOCKED') {
      notify('Your account is blocked. You cannot post listings.', 'error');
      return;
    }
    if (!user.isApproved) {
      notify('Your account is pending admin approval. Please wait for an admin to approve your donor account before posting listings.', 'error');
      return;
    }
    setSubmittingStatus('Initializing...');

    try {
      let location;
      setSubmittingStatus('Acquiring location...');
      try {
        const position = await new Promise<GeolocationPosition>((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(resolve, reject, {
            enableHighAccuracy: false,
            timeout: 8000,
            maximumAge: 60000
          });
        });
        location = { lat: position.coords.latitude, lng: position.coords.longitude };
      } catch (geoError) {
        if (user.registeredLocation) {
          location = user.registeredLocation;
        } else {
          location = { lat: 28.6139, lng: 77.2090 };
          notify('Note: GPS could not be determined. Using registered location.', 'info');
        }
      }

      let flag = undefined;
      if (user.isVerified && user.registeredLocation) {
        const distance = getDistance(
          location.lat, location.lng,
          user.registeredLocation.lat, user.registeredLocation.lng
        );
        if (distance > 100) {
          flag = 'location_mismatch';
        }
      }

      let imageUrl = 'https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=800&q=80';

      if (imageFile) {
        setSubmittingStatus('✨ Gemini analyzing & uploading...');
        try {
          if (imageFile.size > 500 * 1024) {
            imageUrl = await compressImage(imageFile, 800, 0.4);
          } else {
            imageUrl = await compressImage(imageFile, 1200, 0.6);
          }
        } catch (storageError: any) {
          notify(`Image processing failed. Post created with default image.`, 'info');
        }
      }

      setSubmittingStatus('Finalizing post...');
      const newListing = {
        restaurantName,
        quantity,
        foodType,
        location,
        imageUrl,
        timestamp: new Date().toISOString(),
        status: 'pending' as ListingStatus,
        donorUid: user.uid,
        urgency,
        aiDescription: aiAnalysis?.description || null,
        aiSafetyNotes: aiAnalysis?.safetyNotes || null,
        ...(flag && { flag }),
      };

      await addDoc(collection(db, 'food_listings'), newListing);

      setRestaurantName('');
      setQuantity(1);
      setImageFile(null);
      setAiAnalysis(null);
      notify('🎉 Surplus food listing is now live!', 'success');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'food_listings');
    } finally {
      setSubmittingStatus(null);
    }
  };

  const handleCancelListing = async (listingId: string) => {
    const reason = window.prompt('Please provide a reason for cancellation:');
    if (reason === null) return;

    try {
      await updateDoc(doc(db, 'food_listings', listingId), {
        status: 'canceled',
        cancellationReason: reason || 'No reason provided',
      });
      notify('Listing cancelled.', 'info');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `food_listings/${listingId}`);
    }
  };

  const [editingListing, setEditingListing] = useState<string | null>(null);
  const [editQuantity, setEditQuantity] = useState<number>(0);

  const handleUpdateQuantity = async (listingId: string) => {
    try {
      await updateDoc(doc(db, 'food_listings', listingId), { quantity: editQuantity });
      setEditingListing(null);
      notify('Quantity updated.', 'success');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `food_listings/${listingId}`);
    }
  };

  return (
    <div className="space-y-6">
      {user.trustLevel === 'BLOCKED' && (
        <div className="bg-red-50 border border-red-200 p-4 rounded-2xl flex items-center gap-3 text-red-700">
          <AlertCircle className="w-6 h-6" />
          <p className="font-bold">Your account has been blocked due to suspicious activity.</p>
        </div>
      )}

      {!user.isApproved && user.trustLevel !== 'BLOCKED' && (
        <div className="bg-amber-50 border border-amber-200 p-5 rounded-2xl flex items-start gap-4">
          <div className="p-2 bg-amber-100 rounded-xl shrink-0">
            <AlertCircle className="w-5 h-5 text-amber-600" />
          </div>
          <div>
            <p className="font-bold text-amber-900">Pending Admin Approval</p>
            <p className="text-sm text-amber-700 mt-1">Your donor account is awaiting admin approval. Once approved, you'll be able to post food surplus listings. This usually takes less than 24 hours.</p>
          </div>
        </div>
      )}

      <ImpactDashboard user={user} />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-1 space-y-6">
          <div className="bg-white p-6 rounded-3xl shadow-sm border border-gray-100 overflow-hidden">
            <h2 className="text-xl font-bold text-gray-900 mb-6 flex items-center gap-2">
              <Camera className="w-5 h-5 text-blue-500" />
              Capture Surplus Food
            </h2>

            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Image Upload with AI Analysis */}
              <div className="relative group aspect-video bg-gray-50 rounded-2xl border-2 border-dashed border-gray-200 flex flex-col items-center justify-center overflow-hidden transition-all hover:border-blue-300 hover:bg-blue-50/30">
                {imagePreview ? (
                  <>
                    <img src={imagePreview} alt="Preview" className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() => { setImageFile(null); setAiAnalysis(null); }}
                      className="absolute top-2 right-2 p-1.5 bg-black/50 text-white rounded-full hover:bg-black/70 transition-colors"
                      aria-label="Remove image"
                    >
                      <Plus className="w-4 h-4 rotate-45" />
                    </button>
                    {/* AI Analyzing overlay */}
                    {aiAnalyzing && (
                      <div className="absolute inset-0 bg-black/50 flex flex-col items-center justify-center gap-2">
                        <Sparkles className="w-8 h-8 text-violet-400 animate-pulse" />
                        <p className="text-white text-xs font-bold">Gemini analyzing...</p>
                      </div>
                    )}
                  </>
                ) : (
                  <label className="absolute inset-0 flex flex-col items-center justify-center cursor-pointer p-4 text-center">
                    <div className="p-4 rounded-full bg-blue-50 text-blue-500 mb-2 group-hover:scale-110 transition-transform">
                      <Camera className="w-8 h-8" />
                    </div>
                    <p className="text-sm font-bold text-gray-900">TAP TO OPEN CAMERA</p>
                    <p className="text-[10px] text-gray-400 mt-1 uppercase tracking-wider font-bold">AI will auto-fill details</p>
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="hidden"
                      onChange={(e) => setImageFile(e.target.files?.[0] || null)}
                    />
                  </label>
                )}
              </div>

              {/* AI Analysis Result */}
              <AnimatePresence>
                {aiAnalysis && !aiAnalyzing && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    className="bg-linear-to-br from-violet-50 to-blue-50 border border-violet-200 rounded-2xl p-4 space-y-2"
                  >
                    <div className="flex items-center gap-2 mb-1">
                      <Sparkles className="w-4 h-4 text-violet-600" />
                      <span className="text-[10px] font-black text-violet-700 uppercase tracking-widest">Gemini AI Analysis</span>
                    </div>
                    <p className="text-sm font-medium text-gray-800">{aiAnalysis.description}</p>
                    <div className="grid grid-cols-3 gap-2 mt-2">
                      <div className="bg-white rounded-xl p-2 text-center border border-violet-100">
                        <p className="text-[9px] text-gray-400 font-bold uppercase">Quantity</p>
                        <p className="text-sm font-black text-gray-900">~{aiAnalysis.estimatedQuantity}</p>
                      </div>
                      <div className="bg-white rounded-xl p-2 text-center border border-violet-100">
                        <p className="text-[9px] text-gray-400 font-bold uppercase">Type</p>
                        <p className="text-sm font-black text-gray-900 capitalize">{aiAnalysis.foodType}</p>
                      </div>
                      <div className="bg-white rounded-xl p-2 text-center border border-violet-100">
                        <p className="text-[9px] text-gray-400 font-bold uppercase">Shelf life</p>
                        <p className="text-sm font-black text-gray-900">{aiAnalysis.shelfLifeHours}h</p>
                      </div>
                    </div>
                    {aiAnalysis.safetyNotes && (
                      <p className="text-[10px] text-violet-600 font-medium bg-white border border-violet-100 rounded-xl px-3 py-2">
                        ⚠️ {aiAnalysis.safetyNotes}
                      </p>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>

              <div className="space-y-4">
                <div>
                  <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1">Restaurant Name</label>
                  <input
                    type="text"
                    required
                    value={restaurantName}
                    onChange={(e) => setRestaurantName(e.target.value)}
                    className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none bg-gray-50/50"
                    placeholder="e.g. Green Kitchen"
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1">
                      Quantity {aiAnalysis && <span className="text-violet-600">✨ AI</span>}
                    </label>
                    <div className="relative">
                      <input
                        type="number"
                        required
                        min="1"
                        value={quantity}
                        onChange={(e) => setQuantity(parseInt(e.target.value) || 0)}
                        className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none bg-gray-50/50"
                      />
                      <span className="absolute right-3 top-3 text-[10px] font-bold text-gray-400 flex items-center h-full">PCS</span>
                    </div>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1">
                      Type {aiAnalysis && <span className="text-violet-600">✨ AI</span>}
                    </label>
                    <select
                      value={foodType}
                      onChange={(e) => setFoodType(e.target.value as FoodType)}
                      className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none bg-gray-50/50"
                    >
                      <option value="veg">Veg</option>
                      <option value="non-veg">Non-Veg</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1">
                    Urgency {aiAnalysis && <span className="text-violet-600">✨ AI</span>}
                  </label>
                  <select
                    value={urgency}
                    onChange={(e) => setUrgency(e.target.value as UrgencyLevel)}
                    className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none bg-gray-50/50"
                  >
                    <option value="LOW">Low (Good for {'>'} 6 hours)</option>
                    <option value="MEDIUM">Medium (Good for 3-6 hours)</option>
                    <option value="HIGH">High (Consume within 2-3 hours)</option>
                  </select>
                </div>
              </div>

              <button
                type="submit"
                disabled={!!submittingStatus || !imageFile}
                className="w-full bg-blue-600 text-white py-4 rounded-xl font-bold hover:bg-blue-700 transition-all disabled:opacity-50 shadow-lg shadow-blue-200 flex items-center justify-center gap-2 mt-2"
              >
                {submittingStatus ? (
                  <><Loader2 className="w-5 h-5 animate-spin" />{submittingStatus}</>
                ) : (
                  <><Package className="w-5 h-5" />Post Surplus Listing</>
                )}
              </button>
            </form>
          </div>

          {/* Smart Suggestions — powered by Gemini */}
          <div className="bg-white p-6 rounded-3xl shadow-sm border border-gray-100">
            <h2 className="text-xl font-bold text-gray-900 mb-1 flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-violet-500" />
              Smart Suggestions
            </h2>
            <p className="text-[10px] font-bold text-violet-600 uppercase tracking-wider mb-4">Powered by Gemini AI</p>

            {suggestionsLoading ? (
              <div className="space-y-3">
                {[1, 2, 3].map(i => (
                  <div key={i} className="h-16 rounded-2xl bg-gray-100 animate-pulse" />
                ))}
              </div>
            ) : suggestions ? (
              <div className="space-y-4">
                <div className="p-4 bg-orange-50 rounded-2xl border border-orange-100">
                  <p className="text-xs font-bold text-orange-800 uppercase tracking-wider mb-1 flex items-center gap-1">
                    <Sparkles className="w-3 h-3" /> Waste Alert
                  </p>
                  <p className="text-sm text-orange-700">{suggestions.wasteAlert}</p>
                </div>
                <div className="p-4 bg-blue-50 rounded-2xl border border-blue-100">
                  <p className="text-xs font-bold text-blue-800 uppercase tracking-wider mb-1 flex items-center gap-1">
                    <Sparkles className="w-3 h-3" /> Optimal NGO
                  </p>
                  <p className="text-sm text-blue-700">{suggestions.optimalNgo}</p>
                </div>
                <div className="p-4 bg-emerald-50 rounded-2xl border border-emerald-100">
                  <p className="text-xs font-bold text-emerald-800 uppercase tracking-wider mb-1 flex items-center gap-1">
                    <Sparkles className="w-3 h-3" /> Best Pickup Time
                  </p>
                  <p className="text-sm text-emerald-700">{suggestions.bestPickupTime}</p>
                </div>
              </div>
            ) : (
              <p className="text-sm text-gray-400">Could not load suggestions.</p>
            )}
          </div>
        </div>

        <div className="lg:col-span-2 space-y-6">
          <h2 className="text-xl font-bold text-gray-900 flex items-center gap-2">
            <List className="w-5 h-5 text-gray-500" />
            Your Active Listings
            {listings.length > 0 && (
              <div className="flex items-center gap-2">
                <span className="text-[10px] bg-blue-50 text-blue-600 px-2 py-0.5 rounded-full font-bold">
                  {myListings.length} Listings Active
                </span>
                <span className="text-[9px] text-gray-400 font-bold uppercase tracking-tighter">
                  Last Updated: {new Date().toLocaleTimeString()}
                </span>
              </div>
            )}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <AnimatePresence mode="popLayout">
              {myListings.length === 0 && !submittingStatus && (
                <div className="md:col-span-2 py-12 flex flex-col items-center justify-center bg-gray-50/50 rounded-[2.5rem] border-2 border-dashed border-gray-100">
                  <Package className="w-12 h-12 text-gray-200 mb-4" />
                  <p className="text-gray-400 font-bold uppercase text-[10px] tracking-widest text-center px-4">Your surplus listings will appear here</p>
                </div>
              )}
              {myListings.map((listing) => (
                <motion.div
                  key={listing.id}
                  layout
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  className="bg-white p-5 rounded-2xl shadow-sm border border-gray-100 flex flex-col justify-between"
                >
                  {listing.imageUrl && (
                    <div className="h-32 w-full mb-4 overflow-hidden rounded-xl relative">
                      <img src={listing.imageUrl} alt="Food" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                      {listing.status === 'under_review' && (
                        <div className="absolute inset-0 bg-black/60 flex items-center justify-center p-4 text-center">
                          <div className="text-white space-y-1">
                            <AlertCircle className="w-6 h-6 mx-auto text-orange-400" />
                            <p className="text-[10px] font-bold uppercase tracking-wider">Under Review</p>
                          </div>
                        </div>
                      )}
                      {/* AI Badge */}
                      {(listing as any).aiDescription && (
                        <div className="absolute top-2 left-2 px-2 py-1 bg-violet-600/90 text-white text-[9px] font-black uppercase tracking-wider rounded-lg flex items-center gap-1">
                          <Sparkles className="w-2.5 h-2.5" /> AI Analysed
                        </div>
                      )}
                    </div>
                  )}
                  <div>
                    <div className="flex justify-between items-start mb-3">
                      <h3 className="font-bold text-gray-900">{listing.restaurantName}</h3>
                      <UrgencyBadge level={listing.urgency} />
                    </div>
                    {(listing as any).aiDescription && (
                      <p className="text-[10px] text-violet-600 font-medium mb-2 flex items-center gap-1">
                        <Sparkles className="w-3 h-3" />{(listing as any).aiDescription}
                      </p>
                    )}
                    <div className="space-y-2 text-sm text-gray-500">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Package className="w-4 h-4" />
                          {editingListing === listing.id ? (
                            <div className="flex items-center gap-2">
                              <input type="number" className="w-16 p-1 border rounded text-xs" value={editQuantity} onChange={(e) => setEditQuantity(parseInt(e.target.value) || 0)} />
                              <button onClick={() => handleUpdateQuantity(listing.id)} className="text-blue-600 font-bold">Save</button>
                              <button onClick={() => setEditingListing(null)} className="text-gray-400">Esc</button>
                            </div>
                          ) : (
                            <span>{listing.quantity} servings • {listing.foodType}</span>
                          )}
                        </div>
                        {listing.status === 'pending' && editingListing !== listing.id && (
                          <button
                            onClick={() => { setEditingListing(listing.id); setEditQuantity(listing.quantity); }}
                            className="p-1 hover:bg-gray-100 rounded text-blue-600"
                            aria-label="Edit quantity"
                          >
                            <Edit className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <Clock className="w-4 h-4" />
                        <span>{new Date(listing.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                      </div>
                      {listing.estimatedArrival && listing.status === 'picked' && (
                        <div className="flex items-center gap-1.5 p-2 bg-blue-50 text-blue-600 rounded-xl">
                          <Navigation className="w-3 h-3 animate-pulse" />
                          <span className="text-[10px] font-bold uppercase">
                            Volunteer ETA: {new Date(listing.estimatedArrival).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="mt-4 pt-4 border-t border-gray-50 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <StatusBadge status={listing.status} />
                      {listing.status === 'picked' && (
                        <button
                          onClick={() => onTrackTask(listing)}
                          className="p-1.5 bg-blue-50 text-blue-600 rounded-lg hover:bg-blue-100 transition-colors"
                          title="Track Delivery"
                          aria-label="Track delivery"
                        >
                          <Navigation className="w-4 h-4 animate-pulse" />
                        </button>
                      )}
                      {listing.status === 'pending' && (
                        <button
                          onClick={() => handleCancelListing(listing.id)}
                          className="p-1.5 hover:bg-red-50 text-red-400 hover:text-red-500 rounded-lg transition-colors"
                          title="Cancel Listing"
                          aria-label="Cancel listing"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                    {listing.assignedVolunteer && (
                      <div className="flex items-center gap-2 p-2 bg-gray-50 rounded-xl">
                        {users.find(u => u.uid === listing.assignedVolunteer)?.photoURL ? (
                          <img src={users.find(u => u.uid === listing.assignedVolunteer)?.photoURL} alt="Volunteer" className="w-6 h-6 rounded-full object-cover border border-white shadow-sm" />
                        ) : (
                          <div className="w-6 h-6 rounded-full bg-blue-100 flex items-center justify-center text-blue-600">
                            <UserIcon className="w-3 h-3" />
                          </div>
                        )}
                        <div>
                          <p className="text-[10px] font-bold text-gray-900 leading-tight flex items-center gap-1">
                            <Sparkles className="w-2.5 h-2.5 text-violet-500" />
                            {users.find(u => u.uid === listing.assignedVolunteer)?.name || 'AI Matched Volunteer'}
                          </p>
                          <p className="text-[8px] text-gray-400 font-medium uppercase tracking-wider">
                            {users.find(u => u.uid === listing.assignedVolunteer)?.phone || 'En Route'}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
            {myListings.length === 0 && (
              <div className="col-span-full py-12 text-center text-gray-400 bg-white rounded-3xl border border-dashed border-gray-200">
                No active listings. Start by uploading surplus food!
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
