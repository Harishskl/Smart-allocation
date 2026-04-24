import React, { useState } from 'react';
import { motion } from 'motion/react';
import { X, Camera, User as UserIcon, Phone, MapPin, CheckCircle2, Navigation, Store, CreditCard, Car, FileText, Save } from 'lucide-react';
import { updateDoc, doc, deleteField } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../../firebase';
import { UserProfile, VehicleType } from '../../types';
import { VerifiedTick, cn } from '../Shared';
import { compressImage } from '../../utils/imageHelpers';

export function ProfileEditor({ user, onClose }: { user: UserProfile; onClose: () => void }) {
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
             finalPhotoURL = await compressImage(profilePhoto, 600, 0.6);
          }
        })());
      }

      if (licensePhoto) {
        uploadTasks.push((async () => {
          if (licensePhoto.size > 500 * 1024) {
             finalLicenseUrl = await compressImage(licensePhoto, 1200, 0.4);
          } else {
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
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-100 flex items-center justify-center p-2 sm:p-4">
      <motion.div 
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        className="bg-white w-full max-w-md rounded-4xl shadow-2xl overflow-hidden flex flex-col max-h-[95vh]"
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
              className="flex-2 bg-blue-600 text-white py-3 rounded-xl font-bold flex items-center justify-center gap-2 hover:bg-blue-700 transition-colors disabled:opacity-50 shadow-lg shadow-blue-200"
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
