import React, { useState, useEffect } from 'react';
import { onAuthStateChanged, signInWithPopup } from 'firebase/auth';
import { collection, doc, getDoc, setDoc, onSnapshot, query, orderBy, where, addDoc, updateDoc, deleteField, Timestamp, serverTimestamp } from 'firebase/firestore';
import { auth, db, storage, googleProvider, handleFirestoreError, OperationType } from './firebase';
import { signOut } from 'firebase/auth';
import { getToken, onMessage, getMessaging } from 'firebase/messaging';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { UserProfile, FoodListing, UserRole, FoodType, UrgencyLevel, ListingStatus, ScheduledDonation, VehicleType } from './types';
import Layout from './components/Layout';
import MapView from './components/MapView';
import { cn, StarRating, TrustBadge, VerifiedTick, ToastNotification } from './components/Shared';
import TrackingMap from './components/TrackingMap';
import { motion, AnimatePresence } from 'motion/react';
import { Plus, MapPin, Clock, CheckCircle2, AlertCircle, Trash2, User as UserIcon, Package, Navigation, CheckCircle, Heart, List, TrendingUp, TrendingDown, ShieldAlert, Shield, Edit, Save, Phone, Store, CreditCard, Camera, Car, FileText, X } from 'lucide-react';

// --- Utils ---

function getDistance(lat1: number, lon1: number, lat2: number, lon2: number) {
  const R = 6371e3; // metres
  const φ1 = (lat1 * Math.PI) / 180;
  const φ2 = (lat2 * Math.PI) / 180;
  const Δφ = ((lat2 - lat1) * Math.PI) / 180;
  const Δλ = ((lon2 - lon1) * Math.PI) / 180;

  const a = Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
    Math.cos(φ1) * Math.cos(φ2) *
    Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c; // in metres
}

// VerifiedTick removed

// TrustBadge and StarRating removed

async function compressImage(file: File, maxWidth = 1200, quality = 0.7): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = (event) => {
      const img = new Image();
      img.src = event.target?.result as string;
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;

        if (width > maxWidth) {
          height = (maxWidth / width) * height;
          width = maxWidth;
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0, width, height);

        // Return a data URL instead of a blob, to strictly bypass Firebase Storage needs
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        resolve(dataUrl);
      };
      img.onerror = (err) => reject(err);
    };
    reader.onerror = (err) => reject(err);
  });
}

// --- Tracking Container ---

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

  // Determine destination: 
  // 1. If viewer is NGO, destination is THEM
  // 2. If viewer is Volunteer/Admin, destination is the nearest NGO to the listing pickup
  let destination = currentUser.role === 'ngo' ? currentUser.registeredLocation : null;

  if (!destination) {
    const NGOs = users.filter(u => u.role === 'ngo' && u.registeredLocation);
    if (NGOs.length > 0) {
      // Find nearest NGO to the donor pickup location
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

// --- Components ---

function ImpactDashboard({ user }: { user: UserProfile }) {
  const baseMeals = user.role === 'donor' ? (user.totalUploads || 0) * 15 : (user.successfulDeliveries || 0) * 12;
  const mealsProvided = baseMeals + Math.floor((user.reliability || 0) * 10);
  const co2Saved = (mealsProvided * 2.5).toFixed(1);

  const badges = [];
  if (user.successfulDeliveries && user.successfulDeliveries > 0) badges.push({ icon: Heart, label: 'First Rescue', color: 'text-rose-500', bg: 'bg-rose-50' });
  if (user.reliability && user.reliability > 0.9) badges.push({ icon: Shield, label: 'Top Reliable', color: 'text-blue-500', bg: 'bg-blue-50' });
  if (mealsProvided > 50) badges.push({ icon: TrendingUp, label: 'High Impact', color: 'text-emerald-500', bg: 'bg-emerald-50' });
  if (user.role === 'volunteer' && user.successfulDeliveries && user.successfulDeliveries > 10) badges.push({ icon: Navigation, label: 'Road Warrior', color: 'text-purple-500', bg: 'bg-purple-50' });

  return (
    <div className="bg-white p-6 rounded-3xl border border-gray-100 shadow-sm col-span-full">
      <div className="flex items-center justify-between mb-6">
        <h3 className="font-bold text-gray-900 text-lg">Your Impact Dashboard</h3>
        <span className="px-3 py-1 bg-green-50 text-green-600 rounded-full text-[10px] font-bold uppercase tracking-wider">
          Global Rank: Top {(100 - (user.reliability || 0.5) * 20).toFixed(0)}%
        </span>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <div className="p-4 bg-gray-50 rounded-2xl border border-gray-100">
          <div className="text-gray-500 mb-1 flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider">
            <Package className="w-3 h-3 text-emerald-500" /> Meals Served
          </div>
          <div className="text-2xl lg:text-3xl font-black text-gray-900">{mealsProvided}</div>
        </div>
        <div className="p-4 bg-gray-50 rounded-2xl border border-gray-100">
          <div className="text-gray-500 mb-1 flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider">
            <TrendingDown className="w-3 h-3 text-emerald-500" /> CO₂ Diverted
          </div>
          <div className="text-2xl lg:text-3xl font-black text-gray-900">{co2Saved} <span className="text-sm font-bold text-gray-400">kg</span></div>
        </div>
        <div className="p-4 bg-gray-50 rounded-2xl border border-gray-100">
          <div className="text-gray-500 mb-1 flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider">
            <CheckCircle className="w-3 h-3 text-emerald-500" /> Tasks Run
          </div>
          <div className="text-2xl lg:text-3xl font-black text-gray-900">{user.role === 'donor' ? (user.totalUploads||0) : (user.successfulDeliveries||0)}</div>
        </div>
        <div className="p-4 bg-gray-50 rounded-2xl border border-gray-100">
          <div className="text-gray-500 mb-1 flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider">
            <StarRating score={user.rating || 5} />
          </div>
          <div className="text-2xl lg:text-3xl font-black text-gray-900">{user.rating?.toFixed(1) || '5.0'}</div>
        </div>
      </div>

      <div>
        <h4 className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-3">Milestone Badges</h4>
        {badges.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {badges.map((b, i) => (
              <div key={i} className={cn("px-3 py-1.5 rounded-xl flex items-center gap-1.5 font-bold text-[10px] sm:text-xs uppercase tracking-wider", b.bg, b.color)}>
                <b.icon className="w-3 h-3" />
                {b.label}
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs font-semibold text-gray-400">Complete more tasks to start earning badges!</p>
        )}
      </div>
    </div>
  );
}

function ProfileEditor({ user, onClose }: { user: UserProfile; onClose: () => void }) {
  const [editName, setEditName] = useState(user.name);
  const [editPhone, setEditPhone] = useState(user.phone || '');
  const [editAddress, setEditAddress] = useState(user.address || '');
  const [editShopName, setEditShopName] = useState(user.shopName || '');
  const [editAadhar, setEditAadhar] = useState(user.aadharNo || '');
  const [editVehicleNumber, setEditVehicleNumber] = useState(user.vehicleNumber || '');
  const [editVehicleType, setEditVehicleType] = useState<VehicleType>(user.vehicleType || 'bike');
  const [editCapacity, setEditCapacity] = useState(user.capacity || 0);
  const [editNGOCapacity, setEditNGOCapacity] = useState(user.ngoCapacity || 0);
  const [editFoodPreference, setEditFoodPreference] = useState(user.foodPreference || 'any');
  const [capturedLocation, setCapturedLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [profilePhoto, setProfilePhoto] = useState<File | null>(null);
  const [licensePhoto, setLicensePhoto] = useState<File | null>(null);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [submittingStatus, setSubmittingStatus] = useState<string | null>(null);

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingProfile(true);
    try {
      let finalPhotoURL = user.photoURL;
      let finalLicenseUrl = user.drivingLicenseUrl;
      let newVerificationStatus = user.verificationStatus;

      const uploadTasks: Promise<any>[] = [];

      if (profilePhoto) {
        uploadTasks.push((async () => {
          if (profilePhoto.size > 200 * 1024) {
             finalPhotoURL = await compressImage(profilePhoto, 600, 0.4);
          } else {
             // Fallback if small enough, but still output to Base64 to bypass storage needs
             finalPhotoURL = await compressImage(profilePhoto, 600, 0.6);
          }
        })());
      }

      if (licensePhoto) {
        uploadTasks.push((async () => {
          if (licensePhoto.size > 500 * 1024) {
             finalLicenseUrl = await compressImage(licensePhoto, 1200, 0.4);
          } else {
             // Fallback if small enough, but still output to Base64 to bypass storage needs
             finalLicenseUrl = await compressImage(licensePhoto, 800, 0.6);
          }
          newVerificationStatus = 'pending';
        })());
      }

      if (uploadTasks.length > 0) {
        setSubmittingStatus('Optimizing photos...');
        await Promise.all(uploadTasks);
      }

      setSubmittingStatus('Updating profile...');
      
      const updateData: any = {
        name: editName,
        phone: editPhone || deleteField(),
        address: editAddress || deleteField(),
        shopName: editShopName || deleteField(),
        aadharNo: editAadhar || deleteField(),
        photoURL: finalPhotoURL || deleteField(),
        vehicleNumber: editVehicleNumber || deleteField(),
        vehicleType: editVehicleType,
        capacity: editCapacity,
        ngoCapacity: editNGOCapacity,
        foodPreference: editFoodPreference,
        drivingLicenseUrl: finalLicenseUrl || deleteField(),
        verificationStatus: newVerificationStatus,
        ...(capturedLocation && { registeredLocation: capturedLocation }),
      };

      await updateDoc(doc(db, 'users', user.uid), updateData);
      onClose();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}`);
    } finally {
      setIsSavingProfile(false);
      setSubmittingStatus(null);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100] flex items-center justify-center p-2 sm:p-4">
      <motion.div 
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        className="bg-white w-full max-w-md rounded-[2rem] shadow-2xl overflow-hidden flex flex-col max-h-[95vh]"
      >
        <div className="p-6 border-b border-gray-100 flex items-center justify-between shrink-0">
          <div>
            <h2 className="text-xl font-bold text-gray-900">Edit Profile</h2>
            <div className="flex items-center gap-2 mt-1 px-1">
              {user.verificationStatus === 'approved' ? (
                <div className="flex items-center gap-1 text-[10px] text-emerald-600 font-bold uppercase">
                  <VerifiedTick /> Verified Profile
                </div>
              ) : (
                <div className={cn(
                  "text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border",
                  user.verificationStatus === 'pending' ? "bg-orange-50 text-orange-600 border-orange-100" : "bg-gray-50 text-gray-400 border-gray-200"
                )}>
                  {user.verificationStatus === 'none' ? 'Incomplete KYC' : 'Pending Verification'}
                </div>
              )}
            </div>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-gray-100 rounded-full transition-colors text-gray-500">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleUpdateProfile} className="p-6 space-y-6 overflow-y-auto">
          {submittingStatus && (
            <div className="bg-blue-50 text-blue-600 p-3 rounded-2xl text-center text-[10px] font-bold animate-pulse uppercase tracking-widest border border-blue-100 italic">
              {submittingStatus}
            </div>
          )}
          <div className="flex flex-col items-center mb-4">
            <div className="relative group">
              <div className="w-24 h-24 rounded-full overflow-hidden border-4 border-gray-50 flex items-center justify-center bg-gray-100">
                {user.photoURL ? (
                  <img src={user.photoURL} alt="Profile" className="w-full h-full object-cover" />
                ) : (
                  <UserIcon className="w-10 h-10 text-gray-300" />
                )}
              </div>
              <label className="absolute inset-0 bg-black/60 flex flex-col items-center justify-center rounded-full opacity-0 group-hover:opacity-100 cursor-pointer transition-all duration-300">
                <Camera className="w-6 h-6 text-white mb-1" />
                <span className="text-[8px] text-white font-bold uppercase">Change</span>
                <input 
                  type="file" 
                  accept="image/*" 
                  capture="user"
                  className="hidden" 
                  onChange={(e) => setProfilePhoto(e.target.files?.[0] || null)} 
                />
              </label>
            </div>
            {profilePhoto && <p className="text-[10px] text-blue-600 mt-2 font-bold uppercase tracking-wider">New photo selected</p>}
          </div>

          <div className="space-y-3">
            <h3 className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1 px-1">Basic Info</h3>
            <div className="relative">
              <UserIcon className="absolute left-3 top-3 w-4 h-4 text-gray-400" />
              <input 
                type="text" 
                placeholder="Full Name" 
                className="w-full pl-10 pr-4 py-3 bg-gray-50 border border-transparent rounded-xl focus:bg-white focus:border-blue-500 outline-none text-sm transition-all"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                required
              />
            </div>
            <div className="relative">
              <Phone className="absolute left-3 top-3 w-4 h-4 text-gray-400" />
              <input 
                type="tel" 
                placeholder="Phone Number" 
                className="w-full pl-10 pr-4 py-3 bg-gray-50 border border-transparent rounded-xl focus:bg-white focus:border-blue-500 outline-none text-sm transition-all"
                value={editPhone}
                onChange={(e) => setEditPhone(e.target.value)}
              />
            </div>
            <div className="relative">
              <MapPin className="absolute left-3 top-3 w-4 h-4 text-gray-400" />
              <div className="flex gap-2">
                <input 
                  type="text" 
                  placeholder="Address" 
                  className="flex-1 pl-10 pr-4 py-3 bg-gray-50 border border-transparent rounded-xl focus:bg-white focus:border-blue-500 outline-none text-sm transition-all"
                  value={editAddress}
                  onChange={(e) => setEditAddress(e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => {
                    navigator.geolocation.getCurrentPosition(
                      (pos) => {
                        const loc = { lat: pos.coords.latitude, lng: pos.coords.longitude };
                        setCapturedLocation(loc);
                        alert('Location captured successfully! It will be saved when you click Save Profile.');
                      },
                      (err) => alert('Could not get location: ' + err.message)
                    );
                  }}
                  className={cn(
                    "px-3 rounded-xl transition-colors",
                    capturedLocation ? "bg-emerald-50 text-emerald-600" : "bg-blue-50 text-blue-600 hover:bg-blue-100"
                  )}
                  title="Use Current GPS"
                >
                  {capturedLocation ? <CheckCircle2 className="w-4 h-4" /> : <Navigation className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Role Specific Details: Donor */}
            {user.role === 'donor' && (
              <div className="pt-4 space-y-3">
                <h3 className="text-[10px] font-bold text-orange-400 uppercase tracking-widest mb-3 px-1">Restaurant Details</h3>
                <div className="relative">
                  <Store className="absolute left-3 top-3 w-4 h-4 text-gray-400" />
                  <input 
                    type="text" 
                    placeholder="Restaurant Name" 
                    className="w-full pl-10 pr-4 py-3 bg-gray-50 border border-transparent rounded-xl focus:bg-white focus:border-blue-500 outline-none text-sm transition-all"
                    value={editShopName}
                    onChange={(e) => setEditShopName(e.target.value)}
                  />
                </div>
                <div className="relative">
                  <CreditCard className="absolute left-3 top-3 w-4 h-4 text-gray-400" />
                  <input 
                    type="text" 
                    placeholder="Aadhar Number" 
                    className="w-full pl-10 pr-4 py-3 bg-gray-50 border border-transparent rounded-xl focus:bg-white focus:border-blue-500 outline-none text-sm transition-all"
                    value={editAadhar}
                    onChange={(e) => setEditAadhar(e.target.value)}
                  />
                </div>
              </div>
            )}

            {/* Role Specific Details: NGO */}
            {user.role === 'ngo' && (
              <div className="pt-4 space-y-3">
                <h3 className="text-[10px] font-bold text-emerald-400 uppercase tracking-widest mb-3 px-1">Organization Details</h3>
                <div className="relative">
                  <Store className="absolute left-3 top-3 w-4 h-4 text-gray-400" />
                  <input 
                    type="text" 
                    placeholder="NGO Name" 
                    className="w-full pl-10 pr-4 py-3 bg-gray-50 border border-transparent rounded-xl focus:bg-white focus:border-blue-500 outline-none text-sm transition-all"
                    value={editShopName}
                    onChange={(e) => setEditShopName(e.target.value)}
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="bg-gray-50 p-3 rounded-2xl">
                    <label className="text-[10px] uppercase font-bold text-gray-400 block mb-1">Max Capacity</label>
                    <input 
                      type="number" 
                      className="w-full bg-transparent font-bold text-sm outline-none"
                      value={editNGOCapacity}
                      onChange={(e) => setEditNGOCapacity(parseInt(e.target.value) || 0)}
                    />
                  </div>
                  <div className="bg-gray-50 p-3 rounded-2xl">
                    <label className="text-[10px] uppercase font-bold text-gray-400 block mb-1">Preference</label>
                    <select 
                      className="w-full bg-transparent font-bold text-sm uppercase outline-none cursor-pointer"
                      value={editFoodPreference}
                      onChange={(e) => setEditFoodPreference(e.target.value)}
                    >
                      <option value="any">Any</option>
                      <option value="veg">Veg</option>
                      <option value="non-veg">Non-Veg</option>
                    </select>
                  </div>
                </div>
              </div>
            )}

            {/* Role Specific Details: Volunteer */}
            {user.role === 'volunteer' && (
              <>
                <div className="pt-4 space-y-3">
                  <h3 className="text-[10px] font-bold text-blue-400 uppercase tracking-widest mb-3 px-1">Logistics Info</h3>
                  <div className="grid grid-cols-2 gap-3 mb-2">
                    <div className="bg-gray-50 p-3 rounded-2xl">
                      <label className="text-[10px] uppercase font-bold text-gray-400 block mb-1">Vehicle</label>
                      <select 
                        className="w-full bg-transparent font-bold text-sm uppercase outline-none cursor-pointer"
                        value={editVehicleType}
                        onChange={(e) => setEditVehicleType(e.target.value as VehicleType)}
                      >
                        <option value="bike">Bike</option>
                        <option value="car">Car</option>
                      </select>
                    </div>
                    <div className="bg-gray-50 p-3 rounded-2xl">
                      <label className="text-[10px] uppercase font-bold text-gray-400 block mb-1">Capacity (Lts)</label>
                      <input 
                        type="number" 
                        className="w-full bg-transparent font-bold text-sm outline-none"
                        value={editCapacity}
                        onChange={(e) => setEditCapacity(parseInt(e.target.value) || 0)}
                      />
                    </div>
                  </div>
                  <div className="relative">
                    <Car className="absolute left-3 top-3 w-4 h-4 text-gray-400" />
                    <input 
                      type="text" 
                      placeholder="Vehicle Number (e.g. KA 01 AB 1234)" 
                      className="w-full pl-10 pr-4 py-3 bg-gray-50 border border-transparent rounded-xl focus:bg-white focus:border-blue-500 outline-none text-sm transition-all"
                      value={editVehicleNumber}
                      onChange={(e) => setEditVehicleNumber(e.target.value)}
                    />
                  </div>
                </div>

                <div className="pt-4 border-t border-gray-100">
                  <h3 className="text-[10px] font-bold text-blue-400 uppercase tracking-widest mb-3 px-1">KYC Documents</h3>
                  <div className="space-y-3">
                    {user.drivingLicenseUrl && !licensePhoto && (
                      <div className="relative h-32 w-full rounded-2xl overflow-hidden border border-gray-100">
                        <img src={user.drivingLicenseUrl} alt="License" className="w-full h-full object-cover grayscale opacity-50" />
                        <div className="absolute inset-0 flex items-center justify-center bg-black/20 text-white font-bold text-[10px] uppercase select-none">
                          Previously Uploaded
                        </div>
                      </div>
                    )}
                    <label className={cn(
                      "flex flex-col items-center justify-center p-6 border-2 border-dashed rounded-3xl cursor-pointer transition-all",
                      licensePhoto ? "border-emerald-500 bg-emerald-50" : "border-gray-200 hover:border-blue-500 hover:bg-blue-50"
                    )}>
                      {licensePhoto ? (
                        <>
                          <CheckCircle2 className="w-8 h-8 text-emerald-500 mb-2" />
                          <span className="text-sm font-bold text-emerald-700">License Photo Captured</span>
                          <span className="text-[10px] text-emerald-600 mt-1">{licensePhoto.name}</span>
                        </>
                      ) : (
                        <>
                          <FileText className="w-8 h-8 text-gray-400 mb-2" />
                          <span className="text-sm font-bold text-gray-700">{user.drivingLicenseUrl ? 'Update License Photo' : 'Upload Driving License'}</span>
                          <span className="text-[10px] text-gray-400 mt-1 text-center">Needed to accept food delivery tasks</span>
                        </>
                      )}
                      <input 
                        type="file" 
                        accept="image/*" 
                        capture="environment"
                        className="hidden" 
                        onChange={(e) => setLicensePhoto(e.target.files?.[0] || null)} 
                      />
                    </label>
                  </div>
                </div>
              </>
            )}
          </div>

          <div className="flex gap-3 pt-2">
            <button 
              type="button"
              onClick={onClose}
              className="flex-1 bg-gray-100 text-gray-600 py-3 rounded-xl font-bold hover:bg-gray-200 transition-colors"
            >
              Cancel
            </button>
            <button 
              type="submit" 
              disabled={isSavingProfile}
              className="flex-[2] bg-blue-600 text-white py-3 rounded-xl font-bold flex items-center justify-center gap-2 hover:bg-blue-700 transition-colors disabled:opacity-50 shadow-lg shadow-blue-200"
            >
              <Save className="w-4 h-4" />
              {isSavingProfile ? 'Saving...' : 'Save Profile'}
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}

const UrgencyBadge = ({ level }: { level: UrgencyLevel }) => {
  const colors = {
    HIGH: 'bg-red-100 text-red-700 border-red-200',
    MEDIUM: 'bg-orange-100 text-orange-700 border-orange-200',
    LOW: 'bg-green-100 text-green-700 border-green-200',
  };
  return (
    <span className={cn("px-2.5 py-0.5 rounded-full text-xs font-bold border", colors[level])}>
      {level}
    </span>
  );
};

const StatusBadge = ({ status }: { status: ListingStatus }) => {
  const colors = {
    pending: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100',
    picked: 'bg-blue-50 text-blue-700 ring-1 ring-blue-100',
    delivered: 'bg-gray-50 text-gray-400 ring-1 ring-gray-100',
    under_review: 'bg-orange-50 text-orange-700 ring-1 ring-orange-100',
    canceled: 'bg-red-50 text-red-700 ring-1 ring-red-100',
  };
  
  const labels = {
    pending: 'Active (Awaiting Pickup)',
    picked: 'In Transit',
    delivered: 'Completed',
    under_review: 'Security Review',
    canceled: 'Canceled',
  };

  return (
    <span className={cn("px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase tracking-wider", colors[status] || 'bg-gray-100')}>
      {labels[status] || status}
    </span>
  );
};

const CapacityIndicator = ({ current, max, label }: { current: number; max: number; label: string }) => {
  const percentage = isNaN(current / max) ? 0 : Math.min(100, (current / max) * 100);
  return (
    <div className="space-y-2">
      <div className="flex justify-between text-xs font-bold uppercase tracking-wider text-gray-400">
        <span>{label}</span>
        <span>{current} / {max}</span>
      </div>
      <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
        <motion.div 
          initial={{ width: 0 }}
          animate={{ width: `${percentage}%` }}
          className={cn("h-full transition-all", percentage > 80 ? "bg-red-500" : (percentage > 50 ? "bg-orange-500" : "bg-emerald-500"))}
        />
      </div>
    </div>
  );
};

// --- App Logic ---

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
  const [selectedRole, setSelectedRole] = useState<UserRole | null>(null);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [isAdminMode, setIsAdminMode] = useState(false);
  const [trackingTask, setTrackingTask] = useState<FoodListing | null>(null);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);

  const isAdmin = user?.email === 'cocidharish@gmail.com';

  useEffect(() => {
    if (isAdmin && user) {
      // Ensure admin document exists for rules logic backup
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
          vapidKey: 'YOUR_VAPID_KEY_HERE' // User needs to provide this from Firebase Console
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

    // Fetch NGOs for map destination calculation (Admin gets all users for oversight)
    const usersQuery = isAdmin 
      ? collection(db, 'users')
      : query(collection(db, 'users'), where('role', '==', 'ngo'));

    const unsubUsers = onSnapshot(usersQuery, (snapshot) => {
      console.log(`[Snapshot] Syncing users: ${snapshot.size}`);
      setAllUsers(snapshot.docs.map(doc => doc.data() as UserProfile));
    }, (error) => {
      console.warn('Silent permission error on users query (non-critical for UX):', error);
    });

    const q = query(collection(db, 'food_listings'), orderBy('timestamp', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      console.log(`[Snapshot] Syncing food_listings: ${snapshot.size}`);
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
  }, [user]);

  const handleSignIn = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      console.error('Sign in error:', error);
    }
  };

  const handleRoleSelection = async (role: UserRole) => {
    if (!auth.currentUser) return;
    
    // Check if phone exists in verified_donors
    let trustLevel: UserProfile['trustLevel'] = 'LOW';
    let isVerified = false;
    let registeredLocation = undefined;

    if (role === 'donor' && auth.currentUser.phoneNumber) {
      // In a real app, we'd query verified_donors by phone
      // For this demo, we'll simulate the check
      // const q = query(collection(db, 'verified_donors'), where('phone', '==', auth.currentUser.phoneNumber));
      // const snap = await getDocs(q);
      // if (!snap.empty) { ... }
    }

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
      ...(registeredLocation && { registeredLocation }),
    };

    try {
      await setDoc(doc(db, 'users', auth.currentUser.uid), profile);
      setUser(profile);
      setShowRoleSelection(false);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${auth.currentUser.uid}`);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-blue-500"></div>
      </div>
    );
  }

  if (!user && !showRoleSelection) {
    return (
      <div className="min-h-screen bg-white flex flex-col items-center justify-center p-4">
        <motion.div
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          className="max-w-md w-full text-center space-y-8"
        >
          <div className="flex justify-center">
            <div className="p-4 bg-red-50 rounded-3xl">
              <Heart className="w-16 h-16 text-red-500 fill-red-500" />
            </div>
          </div>
          <div className="space-y-2">
            <h1 className="text-4xl font-extrabold text-gray-900 tracking-tight">SmartFood</h1>
            <p className="text-gray-500 text-lg">Connecting surplus food to those who need it most.</p>
          </div>
          <button
            onClick={handleSignIn}
            className="w-full flex items-center justify-center gap-3 bg-gray-900 text-white py-4 px-6 rounded-2xl font-bold hover:bg-gray-800 transition-all active:scale-95 shadow-xl shadow-gray-200"
          >
            <img src="https://www.google.com/favicon.ico" className="w-5 h-5" alt="Google" />
            Continue with Google
          </button>
        </motion.div>
      </div>
    );
  }

  if (showRoleSelection) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
        <div className="max-w-4xl w-full space-y-8">
          <div className="text-center">
            <h2 className="text-3xl font-bold text-gray-900">Choose Your Role</h2>
            <p className="text-gray-500 mt-2">How would you like to contribute to the community?</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[
              { id: 'donor', title: 'Donor', desc: 'Restaurants & Cafes with surplus food.', icon: Package, color: 'blue' },
              { id: 'volunteer', title: 'Volunteer', desc: 'Pick up and deliver food to NGOs.', icon: Navigation, color: 'emerald' },
              { id: 'ngo', title: 'NGO', desc: 'Receive food for those in need.', icon: Heart, color: 'red' },
            ].map((role) => (
              <button
                key={role.id}
                onClick={() => handleRoleSelection(role.id as UserRole)}
                className="bg-white p-8 rounded-3xl border-2 border-transparent hover:border-blue-500 transition-all text-left group shadow-sm hover:shadow-xl"
              >
                <div className={`p-4 rounded-2xl bg-${role.color}-50 text-${role.color}-500 w-fit mb-6 group-hover:scale-110 transition-transform`}>
                  <role.icon className="w-8 h-8" />
                </div>
                <h3 className="text-xl font-bold text-gray-900 mb-2">{role.title}</h3>
                <p className="text-gray-500 text-sm leading-relaxed">{role.desc}</p>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const handleDevSwitchRole = async (newRole: UserRole) => {
    if (!user || user.role === newRole) return;
    try {
      await updateDoc(doc(db, 'users', user.uid), { role: newRole });
      // setUser(prev => prev ? { ...prev, role: newRole } : null); // onSnapshot will handle this
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}`);
    }
  };

  return (
    <Layout 
      user={user} 
      onSignOut={() => signOut(auth)} 
      onProfileClick={() => setShowProfileModal(true)}
      onDevSwitchRole={handleDevSwitchRole}
      isAdmin={isAdmin}
      isAdminMode={isAdminMode}
      onToggleAdminMode={() => setIsAdminMode(!isAdminMode)}
    >
      <AnimatePresence>
        {showProfileModal && user && (
          <ProfileEditor user={user} onClose={() => setShowProfileModal(false)} />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {trackingTask && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <motion.div 
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="bg-white w-full max-w-4xl h-[80vh] rounded-[40px] shadow-2xl overflow-hidden flex flex-col"
            >
              <div className="p-6 border-b border-gray-50 flex items-center justify-between bg-white">
                <div>
                  <h3 className="text-xl font-bold text-gray-900 leading-tight">Live Delivery Tracking</h3>
                  <p className="text-sm text-gray-500">Monitoring volunteer movement to {trackingTask.restaurantName}</p>
                </div>
                <button 
                  onClick={() => setTrackingTask(null)}
                  className="p-3 bg-gray-100 text-gray-500 rounded-2xl hover:bg-gray-200 transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              
              <div className="flex-1 relative">
                {/* Use onSnapshot listener for the specific task if we want true real-time updates inside the modal */}
                {user && <LiveTrackingContainer listingId={trackingTask.id} initialData={trackingTask} currentUser={user} users={allUsers} />}
              </div>

              <div className="p-6 bg-gray-50 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="p-3 bg-blue-100 text-blue-600 rounded-2xl">
                    <Navigation className="w-5 h-5 animate-pulse" />
                  </div>
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-widest text-gray-400">Current Phase</p>
                    <p className="text-sm font-bold text-gray-900 uppercase">Volunteer in Transit</p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-[10px] font-black uppercase tracking-widest text-gray-400">Target ETA</p>
                  <p className="text-sm font-bold text-emerald-600">
                    {trackingTask.estimatedArrival ? new Date(trackingTask.estimatedArrival).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Calculating...'}
                  </p>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      
      {isAdminMode && isAdmin ? (
        <AdminView user={user} listings={listings} />
      ) : (
        <>
          {user.role === 'donor' && <DonorView user={user} listings={listings} users={allUsers} onTrackTask={setTrackingTask} />}
          {user.role === 'volunteer' && <VolunteerView user={user} listings={listings} users={allUsers} onTrackTask={setTrackingTask} />}
          {user.role === 'ngo' && <NGOView user={user} listings={listings} onTrackTask={setTrackingTask} />}
        </>
      )}
      {notification && (
        <ToastNotification 
          message={notification.message} 
          type={notification.type} 
          onClose={() => setNotification(null)} 
        />
      )}
    </Layout>
  );
}

// --- Views ---

function DonorView({ user, listings, users, onTrackTask }: { user: UserProfile; listings: FoodListing[]; users: UserProfile[]; onTrackTask: (task: FoodListing) => void }) {
  const myListings = listings.filter(l => l.donorUid === user.uid && l.status !== 'canceled');

  useEffect(() => {
    console.log('[DonorView] Listings update:', {
      totalListings: listings.length,
      myListingsCount: myListings.length,
      userUid: user.uid
    });
  }, [listings, user.uid, myListings.length]);

  const [restaurantName, setRestaurantName] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [foodType, setFoodType] = useState<FoodType>('veg');
  const [urgency, setUrgency] = useState<UrgencyLevel>('MEDIUM');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);

  useEffect(() => {
    if (!imageFile) {
      setImagePreview(null);
      return;
    }
    const objectUrl = URL.createObjectURL(imageFile);
    setImagePreview(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [imageFile]);

  const [submittingStatus, setSubmittingStatus] = useState<string | null>(null);
  const [scheduledDonations, setScheduledDonations] = useState<ScheduledDonation[]>([]);
  const [showScheduleForm, setShowScheduleForm] = useState(false);

  useEffect(() => {
    const q = query(collection(db, 'scheduled_donations'), orderBy('timeSlot', 'asc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      setScheduledDonations(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as ScheduledDonation)));
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'scheduled_donations');
    });
    return () => unsubscribe();
  }, []);

  const handleScheduleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const form = e.target as HTMLFormElement;
    const formData = new FormData(form);
    const newSchedule = {
      donorId: user.uid,
      expectedQuantity: parseInt(formData.get('quantity') as string),
      timeSlot: formData.get('timeSlot') as string,
      foodType: formData.get('foodType') as FoodType,
      days: Array.from(formData.getAll('days') as string[]),
    };
    try {
      await addDoc(collection(db, 'scheduled_donations'), newSchedule);
      setShowScheduleForm(false);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'scheduled_donations');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (user.trustLevel === 'BLOCKED') {
      alert('Your account is blocked. You cannot post listings.');
      return;
    }
    setSubmittingStatus('Initializing...');
    
    try {
      // Capture current GPS location with timeout and fallback
      let location;
      setSubmittingStatus('Acquiring location...');
      try {
        const position = await new Promise<GeolocationPosition>((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(resolve, reject, { 
            enableHighAccuracy: false, 
            timeout: 8000, 
            maximumAge: 60000 // Cache for 1 min
          });
        });
        location = { lat: position.coords.latitude, lng: position.coords.longitude };
      } catch (geoError) {
        console.warn('Geolocation failed, attempting fallback:', geoError);
        if (user.registeredLocation) {
          location = user.registeredLocation;
        } else {
          location = { lat: 28.6139, lng: 77.2090 }; // Delhi fallback
          alert('Note: GPS location could not be determined. Using default coordinates.');
        }
      }

      // Location Validation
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
        setSubmittingStatus('Compressing & Uploading image...');
        try {
          // Compress to Base64 data string to completely bypass Firebase Storage (prevents 'hangs' or permission errors)
          if (imageFile.size > 500 * 1024) {
            console.log(`[DonorView] Image size ${imageFile.size} exceeds 500KB. Compressing heavily...`);
            imageUrl = await compressImage(imageFile, 800, 0.4);
          } else {
            console.log(`[DonorView] Image size ${imageFile.size} is small. Compressing lightly...`);
            imageUrl = await compressImage(imageFile, 1200, 0.6);
          }
          console.log('[DonorView] Image processed to Base64 successfully.');
        } catch (storageError: any) {
          console.error('[DonorView] Image processing failed:', storageError);
          const errorMsg = storageError.message || 'Unknown processing error';
          alert(`Image processing failed: ${errorMsg}. Your post will still be created with a default image.`);
          // We continue with default image instead of failing the whole post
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
        ...(flag && { flag }),
      };

      console.log('[DonorView] Creating listing document:', newListing);
      const docRef = await addDoc(collection(db, 'food_listings'), newListing);
      console.log('[DonorView] Created document with ID:', docRef.id);
      
      setRestaurantName('');
      setQuantity(1);
      setImageFile(null);
      alert('Success! Your surplus food listing is now active and visible to volunteers.');
      console.log('[DonorView] Listing created successfully');
    } catch (error) {
      console.error('Submission failed:', error);
      handleFirestoreError(error, OperationType.CREATE, 'food_listings');
    } finally {
      setSubmittingStatus(null);
    }
  };

  const handleCancelListing = async (listingId: string) => {
    const reason = window.prompt('Please provide a reason for cancellation:');
    if (reason === null) return; // User clicked cancel
    
    try {
      await updateDoc(doc(db, 'food_listings', listingId), {
        status: 'canceled',
        cancellationReason: reason || 'No reason provided',
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `food_listings/${listingId}`);
    }
  };

  const [editingListing, setEditingListing] = useState<string | null>(null);
  const [editQuantity, setEditQuantity] = useState<number>(0);

  const handleUpdateQuantity = async (listingId: string) => {
    try {
      await updateDoc(doc(db, 'food_listings', listingId), {
        quantity: editQuantity,
      });
      setEditingListing(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `food_listings/${listingId}`);
    }
  };

  return (
    <div className="space-y-6">
      {/* ... rest of component ... */}
      {user.trustLevel === 'BLOCKED' && (
        <div className="bg-red-50 border border-red-200 p-4 rounded-2xl flex items-center gap-3 text-red-700">
          <AlertCircle className="w-6 h-6" />
          <p className="font-bold">Your account has been blocked due to suspicious activity.</p>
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
              <div className="relative group aspect-video bg-gray-50 rounded-2xl border-2 border-dashed border-gray-200 flex flex-col items-center justify-center overflow-hidden transition-all hover:border-blue-300 hover:bg-blue-50/30">
                {imagePreview ? (
                  <>
                    <img 
                      src={imagePreview} 
                      alt="Preview" 
                      className="w-full h-full object-cover" 
                    />
                    <button 
                      type="button"
                      onClick={() => setImageFile(null)}
                      className="absolute top-2 right-2 p-1.5 bg-black/50 text-white rounded-full hover:bg-black/70 transition-colors"
                    >
                      <Plus className="w-4 h-4 rotate-45" />
                    </button>
                  </>
                ) : (
                  <label className="absolute inset-0 flex flex-col items-center justify-center cursor-pointer p-4 text-center">
                    <div className="p-4 rounded-full bg-blue-50 text-blue-500 mb-2 group-hover:scale-110 transition-transform">
                      <Camera className="w-8 h-8" />
                    </div>
                    <p className="text-sm font-bold text-gray-900">TAP TO OPEN CAMERA</p>
                    <p className="text-[10px] text-gray-400 mt-1 uppercase tracking-wider font-bold">Capture food directly</p>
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
                    <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1">Quantity</label>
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
                    <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1">Type</label>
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
                  <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1">Urgency</label>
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
                {submittingStatus || 'Post Surplus Listing'}
                <Package className="w-5 h-5" />
              </button>
            </form>
          </div>

        <div className="bg-white p-6 rounded-3xl shadow-sm border border-gray-100">
          <h2 className="text-xl font-bold text-gray-900 mb-4 flex items-center gap-2">
            <AlertCircle className="w-5 h-5 text-orange-500" />
            Smart Suggestions
          </h2>
          <div className="space-y-4">
            <div className="p-4 bg-orange-50 rounded-2xl border border-orange-100">
              <p className="text-xs font-bold text-orange-800 uppercase tracking-wider mb-1">Waste Alert</p>
              <p className="text-sm text-orange-700">Patterns detect high surplus on Fridays. Suggestion: Reduce preparation by 15% tomorrow.</p>
            </div>
            <div className="p-4 bg-blue-50 rounded-2xl border border-blue-100">
              <p className="text-xs font-bold text-blue-800 uppercase tracking-wider mb-1">Optimal NGO</p>
              <p className="text-sm text-blue-700">Nearest NGO: "Hope Center" (1.2km) has high demand for {foodType} food.</p>
            </div>
            <div className="p-4 bg-emerald-50 rounded-2xl border border-emerald-100">
              <p className="text-xs font-bold text-emerald-800 uppercase tracking-wider mb-1">Best Pickup Time</p>
              <p className="text-sm text-emerald-700">Volunteers are most active in your area between 19:00 - 21:00.</p>
            </div>
          </div>
        </div>

        <div className="bg-white p-6 rounded-3xl shadow-sm border border-gray-100">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-xl font-bold text-gray-900 flex items-center gap-2">
              <Clock className="w-5 h-5 text-purple-500" />
              Scheduled Donations
            </h2>
            <button 
              onClick={() => setShowScheduleForm(!showScheduleForm)}
              className="p-2 bg-purple-50 text-purple-600 rounded-xl hover:bg-purple-100 transition-colors"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>

          {showScheduleForm && (
            <form onSubmit={handleScheduleSubmit} className="mb-6 p-4 bg-gray-50 rounded-2xl space-y-3">
              <input name="quantity" type="number" placeholder="Quantity" className="w-full p-2 rounded-lg border" required />
              <input name="timeSlot" type="text" placeholder="Time Slot (e.g. 18:00-20:00)" className="w-full p-2 rounded-lg border" required />
              <select name="foodType" className="w-full p-2 rounded-lg border">
                <option value="veg">Veg</option>
                <option value="non-veg">Non-Veg</option>
              </select>
              <div className="flex flex-wrap gap-2">
                {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(day => (
                  <label key={day} className="flex items-center gap-1 text-xs">
                    <input type="checkbox" name="days" value={day} /> {day}
                  </label>
                ))}
              </div>
              <button type="submit" className="w-full bg-purple-600 text-white py-2 rounded-lg font-bold">Save Schedule</button>
            </form>
          )}

          <div className="space-y-3">
            {scheduledDonations.map(sd => (
              <div key={sd.id} className="p-3 border border-gray-100 rounded-xl flex justify-between items-center">
                <div>
                  <p className="font-bold text-sm text-gray-900">{sd.expectedQuantity} servings • {sd.foodType}</p>
                  <p className="text-[10px] text-gray-500">{sd.timeSlot} • {sd.days.join(', ')}</p>
                </div>
                <div className="p-2 bg-purple-50 text-purple-600 rounded-lg">
                  <Clock className="w-3 h-3" />
                </div>
              </div>
            ))}
          </div>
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
                  </div>
                )}
                <div>
                  <div className="flex justify-between items-start mb-3">
                    <h3 className="font-bold text-gray-900">{listing.restaurantName}</h3>
                    <UrgencyBadge level={listing.urgency} />
                  </div>
                  <div className="space-y-2 text-sm text-gray-500">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Package className="w-4 h-4" />
                        {editingListing === listing.id ? (
                          <div className="flex items-center gap-2">
                            <input 
                              type="number" 
                              className="w-16 p-1 border rounded text-xs" 
                              value={editQuantity} 
                              onChange={(e) => setEditQuantity(parseInt(e.target.value) || 0)}
                            />
                            <button onClick={() => handleUpdateQuantity(listing.id)} className="text-blue-600 font-bold">Save</button>
                            <button onClick={() => setEditingListing(null)} className="text-gray-400">Esc</button>
                          </div>
                        ) : (
                          <span>{listing.quantity} servings • {listing.foodType}</span>
                        )}
                      </div>
                      {listing.status === 'pending' && editingListing !== listing.id && (
                        <button 
                          onClick={() => {
                            setEditingListing(listing.id);
                            setEditQuantity(listing.quantity);
                          }}
                          className="p-1 hover:bg-gray-100 rounded text-blue-600"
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
                      >
                        <Navigation className="w-4 h-4 animate-pulse" />
                      </button>
                    )}
                    {listing.status === 'pending' && (
                      <button 
                        onClick={() => handleCancelListing(listing.id)}
                        className="p-1.5 hover:bg-red-50 text-red-400 hover:text-red-500 rounded-lg transition-colors"
                        title="Cancel Listing"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                  {listing.assignedVolunteer && (
                    <div className="flex items-center gap-2 p-2 bg-gray-50 rounded-xl">
                      {users.find(u => u.uid === listing.assignedVolunteer)?.photoURL ? (
                        <img 
                          src={users.find(u => u.uid === listing.assignedVolunteer)?.photoURL} 
                          alt="Volunteer" 
                          className="w-6 h-6 rounded-full object-cover border border-white shadow-sm"
                        />
                      ) : (
                        <div className="w-6 h-6 rounded-full bg-blue-100 flex items-center justify-center text-blue-600">
                          <UserIcon className="w-3 h-3" />
                        </div>
                      )}
                      <div>
                        <p className="text-[10px] font-bold text-gray-900 leading-tight">
                          {users.find(u => u.uid === listing.assignedVolunteer)?.name || 'Volunteer Assigned'}
                        </p>
                        <p className="text-[8px] text-gray-400 font-medium uppercase tracking-wider">
                          {users.find(u => u.uid === listing.assignedVolunteer)?.phone || 'Volunteer In Route'}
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

function VolunteerView({ user, listings, users, onTrackTask }: { user: UserProfile; listings: FoodListing[]; users: UserProfile[]; onTrackTask: (task: FoodListing) => void }) {
  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');
  const [maxDistance, setMaxDistance] = useState<number>(10); // Default 10km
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
      const isAvailable = l.status === 'pending' || (l.status === 'picked' && l.assignedVolunteer === user.uid);
      if (!isAvailable) return false;
      
      // Capacity Check
      if (user.capacity && l.quantity > user.capacity) return false;

      if (userLocation && l.location) {
        const distance = getDistance(userLocation.lat, userLocation.lng, l.location.lat, l.location.lng) / 1000;
        return distance <= maxDistance;
      }
      return true;
    })
    .sort((a, b) => {
      // Smart Ranking Score
      const getScore = (l: FoodListing) => {
        let s = 0;
        if (l.urgency === 'HIGH') s += 100;
        if (l.urgency === 'MEDIUM') s += 50;
        if (l.status === 'picked') s += 1000; // Keep my active tasks at top
        if (userLocation && l.location) {
          const d = getDistance(userLocation.lat, userLocation.lng, l.location.lat, l.location.lng) / 1000;
          s += (10 - d) * 10; // Proximity bonus

          // Dynamic Priority: Count available volunteers within 5km of this listing
          const nearbyVolunteers = users.filter(u => 
            u.uid !== user.uid && 
            u.role === 'volunteer' && 
            u.available === true && 
            u.registeredLocation && 
            (getDistance(u.registeredLocation.lat, u.registeredLocation.lng, l.location.lat, l.location.lng) / 1000) < 5
          ).length;

          // The fewer the volunteers nearby, the higher the priority for me to take it!
          // Give a solid bonus if there are very few volunteers around it.
          s += Math.max(0, (5 - nearbyVolunteers) * 15);
        }
        return s;
      };
      return getScore(b) - getScore(a);
    });

  const handleAcceptTask = async (listingId: string) => {
    if (user.verificationStatus !== 'approved') {
      alert('Verification required to accept tasks. Please complete your KYC in the profile editor and wait for approval.');
      return;
    }
    try {
      // Default ETA: 30 minutes from now
      const defaultETA = new Date(Date.now() + 30 * 60000).toISOString();
      await updateDoc(doc(db, 'food_listings', listingId), {
        status: 'picked',
        assignedVolunteer: user.uid,
        estimatedArrival: defaultETA
      });
      // Increment tasks for performance tracking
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
      const tempEl = document.getElementById(`temp-${listingId}`) as HTMLInputElement;

      await updateDoc(doc(db, 'food_listings', listingId), {
        status: 'delivered',
        packagingIntact: pkgEl?.checked || false,
        temperatureSafe: tempEl?.checked || false
      });
      
      // Update Volunteer Reliability
      const newReliability = Math.min(1.0, (user.reliability || 1.0) + 0.05); // Slight boost per success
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
                        const el2 = document.getElementById(`temp-${task.id}`) as HTMLInputElement;
                        const btn = document.getElementById(`btn-${task.id}`) as HTMLButtonElement;
                        if (btn) btn.disabled = !(el.checked && el2.checked);
                      }}
                    />
                    <span className="text-sm font-medium text-gray-700">Food packaging is fully sealed and intact</span>
                  </label>
                  <label className="flex items-center gap-3 cursor-pointer">
                    <input 
                      type="checkbox" 
                      id={`temp-${task.id}`}
                      className="w-4 h-4 rounded text-emerald-500 focus:ring-emerald-500" 
                      onChange={(e) => {
                        const el = document.getElementById(`pkg-${task.id}`) as HTMLInputElement;
                        const el2 = document.getElementById(`temp-${task.id}`) as HTMLInputElement;
                        const btn = document.getElementById(`btn-${task.id}`) as HTMLButtonElement;
                        if (btn) btn.disabled = !(el.checked && el2.checked);
                      }}
                    />
                    <span className="text-sm font-medium text-gray-700">Food was kept in thermal bag / safe temp</span>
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
                  disabled={task.status === 'picked'} // Disabled initially, enabled by checkboxes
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
        {filteredListings.length === 0 && (
          <div className="col-span-full py-20 text-center space-y-4">
            <div className="p-4 bg-gray-100 rounded-full w-fit mx-auto">
              <CheckCircle2 className="w-12 h-12 text-gray-400" />
            </div>
            <p className="text-gray-500 font-medium">No tasks found within {maxDistance}km. Try increasing the range!</p>
          </div>
        )}
      </div>
      )}
    </div>
  );
}

function NGOView({ user, listings, onTrackTask }: { user: UserProfile; listings: FoodListing[]; onTrackTask: (task: FoodListing) => void }) {
  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');
  const [dashboardMode, setDashboardMode] = useState<'monitoring' | 'deliveries'>('monitoring');
  const [maxDistance, setMaxDistance] = useState<number>(10);
  const [statusFilter, setStatusFilter] = useState<ListingStatus | 'all'>('all');
  const [urgencyFilter, setUrgencyFilter] = useState<UrgencyLevel | 'all'>('all');
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(user.registeredLocation || null);
  const [currentDemand, setCurrentDemand] = useState(user.currentDemand || 50);
  const [isUpdatingDemand, setIsUpdatingDemand] = useState(false);

  const handleUpdateDemand = async () => {
    setIsUpdatingDemand(true);
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        currentDemand,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}`);
    } finally {
      setIsUpdatingDemand(false);
    }
  };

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
    if (userLocation) {
      const distance = getDistance(userLocation.lat, userLocation.lng, l.location.lat, l.location.lng) / 1000;
      return distance <= maxDistance;
    }
    return true;
  });

  const deliveredListings = listings.filter(l => l.status === 'delivered');

  const filteredListings = (dashboardMode === 'monitoring' ? monitoringListings : deliveredListings).filter(l => {
    if (userLocation) {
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
          <h3 className="font-bold text-gray-900 mb-4">Demand Prediction</h3>
          <div className="flex items-center gap-3 p-3 bg-emerald-50 rounded-2xl border border-emerald-100">
            <TrendingUp className="w-5 h-5 text-emerald-600" />
            <div>
              <p className="text-xs font-bold text-emerald-800">Spike Expected</p>
              <p className="text-[10px] text-emerald-600">Demand likely to increase by 20% this weekend.</p>
            </div>
          </div>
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

function AdminView({ user, listings }: { user: UserProfile; listings: FoodListing[] }) {
  const [activeTab, setActiveTab] = useState<'donors' | 'volunteers' | 'ngos' | 'monitoring' | 'analytics'>('analytics');
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [verifiedDonors, setVerifiedDonors] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    // Fetch users
    const unsubUsers = onSnapshot(collection(db, 'users'), (snapshot) => {
      setUsers(snapshot.docs.map(doc => doc.data() as UserProfile));
      setIsLoading(false);
    }, (error) => {
      console.error('Admin users fetch error:', error);
      // Only throw if critical, otherwise just log and handle
      if (activeTab !== 'analytics') handleFirestoreError(error, OperationType.LIST, 'users');
    });

    // Fetch verified donors registry
    const unsubDocs = onSnapshot(collection(db, 'verified_donors'), (snapshot) => {
      setVerifiedDonors(snapshot.docs.map(doc => doc.data()));
    }, (error) => console.error('Admin donors registry fetch error:', error));

    return () => {
      unsubUsers();
      unsubDocs();
    };
  }, []);

  const handleUpdateUserStatus = async (uid: string, updates: Partial<UserProfile>) => {
    try {
      await updateDoc(doc(db, 'users', uid), updates);
      // Log action
      await addDoc(collection(db, 'audit_logs'), {
        timestamp: new Date().toISOString(),
        adminUid: user.uid,
        action: 'UPDATE_USER_VERIFICATION',
        targetId: uid,
        details: JSON.stringify(updates)
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
    }
  };

  const handleListingAction = async (listingId: string, action: 'cancel' | 'reassign' | 'reset') => {
    try {
      if (action === 'cancel') {
        await updateDoc(doc(db, 'food_listings', listingId), { status: 'canceled', cancellationReason: 'Admin Action' });
      } else if (action === 'reset') {
        await updateDoc(doc(db, 'food_listings', listingId), { status: 'pending', assignedVolunteer: null, estimatedArrival: null });
      }
      // Log action
      await addDoc(collection(db, 'audit_logs'), {
        timestamp: new Date().toISOString(),
        adminUid: user.uid,
        action: `LISTING_${action.toUpperCase()}`,
        targetId: listingId,
        details: 'Admin override'
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `food_listings/${listingId}`);
    }
  };

  const handleAdjustTrust = async (targetUser: UserProfile, action: 'inc' | 'dec' | 'block') => {
    let newScore = targetUser.trustScore || 0;
    let newLevel = targetUser.trustLevel;

    if (action === 'inc') {
      newScore += 10;
      if (newLevel === 'LOW' && newScore >= 30) newLevel = 'MEDIUM';
      else if (newLevel === 'MEDIUM' && newScore >= 70) newLevel = 'HIGH';
      else if (newLevel === 'BLOCKED') newLevel = 'LOW';
    } else if (action === 'dec') {
      newScore = Math.max(0, newScore - 10);
      if (newLevel === 'HIGH' && newScore < 70) newLevel = 'MEDIUM';
      else if (newLevel === 'MEDIUM' && newScore < 30) newLevel = 'LOW';
    } else if (action === 'block') {
      newLevel = 'BLOCKED';
    }

    await handleUpdateUserStatus(targetUser.uid, { trustScore: newScore, trustLevel: newLevel });
  };

  const TrustActions = ({ targetUser }: { targetUser: UserProfile }) => (
    <div className="flex items-center gap-2">
      <div className="flex flex-col items-center px-3 py-1 bg-gray-50 rounded-lg min-w-[60px]">
        <span className="text-[8px] font-bold text-gray-400 uppercase leading-none mb-1">Score</span>
        <span className="text-xs font-black text-gray-900 leading-none">{targetUser.trustScore}</span>
      </div>
      <button 
        onClick={() => handleAdjustTrust(targetUser, 'inc')}
        className="p-2 bg-emerald-50 text-emerald-600 rounded-xl hover:bg-emerald-100 transition-colors"
        title="Increase Trust"
      >
        <TrendingUp className="w-3.5 h-3.5" />
      </button>
      <button 
        onClick={() => handleAdjustTrust(targetUser, 'dec')}
        className="p-2 bg-orange-50 text-orange-600 rounded-xl hover:bg-orange-100 transition-colors"
        title="Decrease Trust"
      >
        <TrendingDown className="w-3.5 h-3.5" />
      </button>
      {targetUser.trustLevel !== 'BLOCKED' ? (
        <button 
          onClick={() => handleAdjustTrust(targetUser, 'block')}
          className="p-2 bg-red-50 text-red-600 rounded-xl hover:bg-red-100 transition-colors"
          title="Block User"
        >
          <ShieldAlert className="w-3.5 h-3.5" />
        </button>
      ) : (
        <span className="px-3 py-2 bg-red-600 text-white text-[8px] font-black uppercase rounded-xl tracking-widest">Blocked</span>
      )}
    </div>
  );

  if (isLoading) return <div className="p-12 text-center text-gray-500 font-bold uppercase tracking-widest animate-pulse">Loading Admin Engine...</div>;

  const donors = users.filter(u => u.role === 'donor');
  const volunteers = users.filter(u => u.role === 'volunteer');
  const ngos = users.filter(u => u.role === 'ngo');

  return (
    <div className="flex flex-col md:flex-row gap-8">
      {/* Sidebar */}
      <div className="w-full md:w-64 space-y-2">
        <div className="bg-gray-900 text-white p-6 rounded-3xl mb-6 shadow-xl shadow-gray-200">
          <p className="text-[10px] uppercase font-black tracking-widest text-emerald-400 mb-1">System Controller</p>
          <h2 className="text-xl font-black">Admin Panel</h2>
        </div>
        
        {[
          { id: 'analytics', label: 'Analytics', icon: TrendingUp },
          { id: 'donors', label: 'Donors', icon: Store },
          { id: 'volunteers', label: 'Volunteers', icon: UserIcon },
          { id: 'ngos', label: 'NGOs', icon: Heart },
          { id: 'monitoring', label: 'Food Tracking', icon: Navigation }
        ].map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id as any)}
            className={cn(
              "w-full flex items-center gap-3 px-6 py-4 rounded-2xl font-bold transition-all uppercase text-[10px] tracking-widest",
              activeTab === tab.id 
                ? "bg-blue-600 text-white shadow-lg shadow-blue-200" 
                : "bg-white text-gray-500 hover:bg-gray-50 border border-gray-100"
            )}
          >
            <tab.icon className="w-4 h-4" />
            {tab.label}
          </button>
        ))}
      </div>

      {/* Main Content */}
      <div className="flex-1 bg-white rounded-3xl border border-gray-100 shadow-sm overflow-hidden flex flex-col min-h-[600px]">
        <div className="p-8 border-b border-gray-50 flex items-center justify-between bg-white sticky top-0 z-10">
          <div>
            <h3 className="text-2xl font-black text-gray-900 capitalize">{activeTab} Management</h3>
            <p className="text-sm text-gray-500">Global system oversight and verification</p>
          </div>
        </div>

        <div className="p-8 overflow-y-auto flex-1">
          {activeTab === 'analytics' && (
            <div className="space-y-8">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {[
                  { label: 'Donors', val: donors.length, icon: Store, color: 'text-orange-600', bg: 'bg-orange-50' },
                  { label: 'Volunteers', val: volunteers.length, icon: UserIcon, color: 'text-blue-600', bg: 'bg-blue-50' },
                  { label: 'NGOs', val: ngos.length, icon: Heart, color: 'text-emerald-600', bg: 'bg-emerald-50' },
                  { label: 'Deliveries', val: listings.filter(l => l.status === 'delivered').length, icon: Package, color: 'text-purple-600', bg: 'bg-purple-50' }
                ].map((stat, i) => (
                  <div key={i} className="p-6 rounded-3xl border border-gray-50 bg-gray-50/50">
                    <stat.icon className={cn("w-6 h-6 mb-3", stat.color)} />
                    <p className="text-3xl font-black text-gray-900">{stat.val}</p>
                    <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">{stat.label}</p>
                  </div>
                ))}
              </div>
              
              <div className="bg-gray-900 text-white p-8 rounded-3xl relative overflow-hidden">
                <div className="relative z-10">
                  <h4 className="text-lg font-bold mb-2">System Health</h4>
                  <div className="space-y-4">
                    <div className="flex justify-between text-xs">
                      <span>Verification Pipeline</span>
                      <span className="text-emerald-400">{volunteers.filter(v => v.verificationStatus === 'pending').length} Action Required</span>
                    </div>
                    <div className="flex justify-between text-xs">
                      <span>Flagged Listings</span>
                      <span className="text-red-400">{listings.filter(l => l.flag === 'location_mismatch').length} Suspicious</span>
                    </div>
                  </div>
                </div>
                <div className="absolute top-0 right-0 w-32 h-32 bg-blue-500/20 rounded-full -translate-y-1/2 translate-x-1/2 blur-2xl" />
              </div>
            </div>
          )}

          {activeTab === 'donors' && (
            <div className="divide-y divide-gray-50">
              {donors.map(donor => (
                <div key={donor.uid} className="py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <div className="w-12 h-12 rounded-2xl bg-orange-100 text-orange-600 flex items-center justify-center font-black relative">
                      {donor.name.charAt(0)}
                      {donor.isVerified && (
                        <div className="absolute -top-1 -right-1 bg-white rounded-full p-0.5">
                          <VerifiedTick />
                        </div>
                      )}
                    </div>
                    <div>
                      <h4 className="font-bold text-gray-900">{donor.name}</h4>
                      <div className="flex items-center gap-2 mt-1">
                        <TrustBadge level={donor.trustLevel} />
                        <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider">{donor.role} • {donor.trustLevel}</span>
                      </div>
                    </div>
                  </div>
                  <TrustActions targetUser={donor} />
                </div>
              ))}
            </div>
          )}

          {activeTab === 'volunteers' && (
            <div className="divide-y divide-gray-50">
              {volunteers.map(volunteer => (
                <div key={volunteer.uid} className="py-6 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-4">
                      {volunteer.photoURL ? (
                        <img src={volunteer.photoURL} alt="Vol" className="w-12 h-12 rounded-xl object-cover" />
                      ) : (
                        <div className="w-12 h-12 rounded-xl bg-blue-100 text-blue-600 flex items-center justify-center">
                          <UserIcon className="w-6 h-6" />
                        </div>
                      )}
                      <div>
                        <h4 className="font-bold text-gray-900">{volunteer.name}</h4>
                        <div className="flex flex-wrap items-center gap-2 mt-1">
                          <div className={cn(
                            "text-[8px] font-bold uppercase px-2 py-0.5 rounded-full border",
                            volunteer.verificationStatus === 'approved' ? "bg-emerald-50 text-emerald-600 border-emerald-100" :
                            volunteer.verificationStatus === 'pending' ? "bg-orange-50 text-orange-600 border-orange-100" :
                            "bg-gray-50 text-gray-400 border-gray-200"
                          )}>
                            {volunteer.verificationStatus}
                          </div>
                          <TrustBadge level={volunteer.trustLevel} />
                          <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest leading-none"> Reliability: {Math.round((volunteer.reliability || 1.0) * 100)}%</span>
                        </div>
                      </div>
                    </div>
                    
                    <div className="flex flex-col items-end gap-2">
                      <TrustActions targetUser={volunteer} />
                      <div className="flex gap-2">
                        <button 
                          onClick={() => handleUpdateUserStatus(volunteer.uid, { verificationStatus: 'approved', isVerified: true })}
                          className="px-3 py-1.5 bg-blue-600 text-white text-[8px] font-black uppercase rounded-lg shadow-lg shadow-blue-100 transition-all hover:scale-105"
                        >
                          Approve KYC
                        </button>
                        <button 
                          onClick={() => handleUpdateUserStatus(volunteer.uid, { verificationStatus: 'rejected', isVerified: false })}
                          className="px-3 py-1.5 bg-gray-100 text-gray-600 text-[8px] font-black uppercase rounded-lg transition-all hover:bg-gray-200"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  </div>
                  {volunteer.drivingLicenseUrl && (
                    <div className="ml-16">
                      <p className="text-[10px] font-bold text-gray-400 uppercase mb-2">License Preview</p>
                      <img 
                        src={volunteer.drivingLicenseUrl} 
                        alt="License" 
                        className="h-32 rounded-2xl border border-gray-100 shadow-sm cursor-zoom-in hover:scale-[1.02] transition-transform" 
                        referrerPolicy="no-referrer"
                        onClick={() => window.open(volunteer.drivingLicenseUrl, '_blank')}
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {activeTab === 'ngos' && (
            <div className="divide-y divide-gray-50">
              {ngos.map(ngo => (
                <div key={ngo.uid} className="py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <div className="w-12 h-12 rounded-2xl bg-red-100 text-red-600 flex items-center justify-center font-black">
                      <Heart className="w-6 h-6" />
                    </div>
                    <div>
                      <h4 className="font-bold text-gray-900">{ngo.name}</h4>
                      <div className="flex items-center gap-2 mt-1">
                        <TrustBadge level={ngo.trustLevel} />
                        <span className="text-[10px] text-gray-400 font-bold uppercase tracking-wider">{ngo.role} • {ngo.trustLevel}</span>
                      </div>
                    </div>
                  </div>
                  <TrustActions targetUser={ngo} />
                </div>
              ))}
            </div>
          )}

          {activeTab === 'monitoring' && (
            <div className="divide-y divide-gray-50">
              {listings.map(listing => (
                <div key={listing.id} className="py-4 flex items-center justify-between">
                  <div className="flex items-center gap-4">
                    {listing.imageUrl ? (
                      <img src={listing.imageUrl} className="w-12 h-12 rounded-xl object-cover border border-gray-100 shadow-sm" alt="Food" referrerPolicy="no-referrer" />
                    ) : (
                      <div className={cn(
                        "p-3 rounded-2xl",
                        listing.status === 'delivered' ? "bg-emerald-50 text-emerald-600" :
                        listing.status === 'picked' ? "bg-blue-50 text-blue-600" : "bg-gray-50 text-gray-400"
                      )}>
                        <Package className="w-5 h-5" />
                      </div>
                    )}
                    <div>
                      <h4 className="font-bold text-gray-900">{listing.restaurantName}</h4>
                      <div className="flex items-center gap-2 mt-0.5">
                        <StatusBadge status={listing.status} />
                        <span className="text-[10px] text-gray-400 font-bold uppercase">{listing.quantity} Servings</span>
                        {listing.flag && <span className="px-1.5 py-0.5 bg-red-100 text-red-600 text-[8px] font-black uppercase rounded tracking-tighter">FRAUD ALERT</span>}
                      </div>
                    </div>
                  </div>
                  {listing.status !== 'delivered' && (
                    <div className="flex gap-1">
                      {listing.status === 'picked' && (
                        <button 
                          onClick={() => handleListingAction(listing.id, 'reset')}
                          className="p-2 text-gray-400 hover:text-orange-600 transition-colors"
                          title="Reset/Unassign Task"
                        >
                          <Navigation className="w-5 h-5 rotate-180" />
                        </button>
                      )}
                      <button 
                        onClick={() => handleListingAction(listing.id, 'cancel')}
                        className="p-2 text-gray-400 hover:text-red-600 transition-colors"
                        title="Cancel Task"
                      >
                        <Trash2 className="w-5 h-5" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
