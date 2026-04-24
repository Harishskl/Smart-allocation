import React, { useState, useEffect } from 'react';
import { collection, doc, onSnapshot, updateDoc, addDoc } from 'firebase/firestore';
import { TrendingUp, Store, User as UserIcon, Heart, Navigation, Package, Trash2, ShieldAlert, TrendingDown, CheckCircle2, XCircle } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { UserProfile, FoodListing } from '../types';
import { cn, TrustBadge, VerifiedTick } from '../components/Shared';
import { StatusBadge } from '../components/SharedUI/Badges';

export function AdminView({ user, listings, notify }: { user: UserProfile; listings: FoodListing[]; notify: (msg: string, type?: 'success' | 'error' | 'info') => void }) {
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
                      <span>Donors Pending Approval</span>
                      <span className="text-amber-400 font-bold">{donors.filter(d => !d.isApproved).length} Awaiting</span>
                    </div>
                    <div className="flex justify-between text-xs">
                      <span>Volunteers Pending Approval</span>
                      <span className="text-amber-400 font-bold">{volunteers.filter(v => !v.isApproved).length} Awaiting</span>
                    </div>
                    <div className="flex justify-between text-xs">
                      <span>KYC Verification Pipeline</span>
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
              {donors.length === 0 && (
                <p className="py-12 text-center text-gray-400 font-bold uppercase text-[10px] tracking-widest">No donors registered yet.</p>
              )}
              {donors.map(donor => (
                <div key={donor.uid} className="py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <div className="w-12 h-12 rounded-2xl bg-orange-100 text-orange-600 flex items-center justify-center font-black text-lg relative">
                      {donor.name.charAt(0)}
                      {donor.isVerified && (
                        <div className="absolute -top-1 -right-1 bg-white rounded-full p-0.5">
                          <VerifiedTick />
                        </div>
                      )}
                    </div>
                    <div>
                      <h4 className="font-bold text-gray-900">{donor.name}</h4>
                      <p className="text-[10px] text-gray-400">{donor.email}</p>
                      <div className="flex items-center gap-2 mt-1">
                        <TrustBadge level={donor.trustLevel} />
                        <span className={cn(
                          "text-[8px] font-bold uppercase px-2 py-0.5 rounded-full border",
                          donor.isApproved ? "bg-emerald-50 text-emerald-600 border-emerald-100" : "bg-amber-50 text-amber-600 border-amber-100"
                        )}>
                          {donor.isApproved ? '✓ Approved' : 'Pending Approval'}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-2">
                    <TrustActions targetUser={donor} />
                    <div className="flex gap-2">
                      {!donor.isApproved ? (
                        <button
                          onClick={() => { handleUpdateUserStatus(donor.uid, { isApproved: true }); notify(`${donor.name} approved!`, 'success'); }}
                          className="flex items-center gap-1 px-3 py-1.5 bg-emerald-600 text-white text-[8px] font-black uppercase rounded-lg shadow-lg shadow-emerald-100 hover:bg-emerald-700 transition-all"
                        >
                          <CheckCircle2 className="w-3 h-3" /> Approve
                        </button>
                      ) : (
                        <button
                          onClick={() => { handleUpdateUserStatus(donor.uid, { isApproved: false }); notify(`${donor.name} approval revoked.`, 'info'); }}
                          className="flex items-center gap-1 px-3 py-1.5 bg-gray-100 text-gray-600 text-[8px] font-black uppercase rounded-lg hover:bg-gray-200 transition-all"
                        >
                          <XCircle className="w-3 h-3" /> Revoke
                        </button>
                      )}
                    </div>
                  </div>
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
                          onClick={() => { handleUpdateUserStatus(volunteer.uid, { isApproved: true, verificationStatus: 'approved', isVerified: true }); notify(`${volunteer.name} approved!`, 'success'); }}
                          className="flex items-center gap-1 px-3 py-1.5 bg-emerald-600 text-white text-[8px] font-black uppercase rounded-lg shadow-lg shadow-emerald-100 hover:bg-emerald-700 transition-all"
                        >
                          <CheckCircle2 className="w-3 h-3" /> Approve & Verify
                        </button>
                        <button 
                          onClick={() => handleUpdateUserStatus(volunteer.uid, { verificationStatus: 'rejected', isVerified: false, isApproved: false })}
                          className="flex items-center gap-1 px-3 py-1.5 bg-gray-100 text-gray-600 text-[8px] font-black uppercase rounded-lg transition-all hover:bg-gray-200"
                        >
                          <XCircle className="w-3 h-3" /> Reject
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
