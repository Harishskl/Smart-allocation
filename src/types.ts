export type UserRole = 'donor' | 'volunteer' | 'ngo';
export type TrustLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'BLOCKED';
export type VerificationStatus = 'none' | 'pending' | 'approved' | 'rejected';
export type VehicleType = 'bike' | 'car';

export interface UserProfile {
  uid: string;
  email: string;
  phone?: string;
  role: UserRole;
  name: string;
  photoURL?: string;
  address?: string;
  shopName?: string;
  aadharNo?: string;
  fcmToken?: string;
  trustLevel: TrustLevel;
  trustScore: number;
  isVerified: boolean;
  isApproved?: boolean; // Admin sets this true → Donor/Volunteer can post/pickup food
  totalUploads: number;
  successfulDeliveries: number;
  cancellations: number;
  reports: number;
  rating: number;
  registeredLocation?: { lat: number; lng: number };
  // KYC & Verification
  verificationStatus: VerificationStatus;
  rejectionReason?: string;
  drivingLicenseUrl?: string;
  vehicleNumber?: string;
  acceptedTasks?: number;
  // Volunteer specific
  vehicleType?: VehicleType;
  capacity?: number;
  reliability?: number;
  available?: boolean;
  // NGO specific
  currentDemand?: number;
  foodPreference?: FoodType | 'any';
  ngoCapacity?: number;
}

export type FoodType = 'veg' | 'non-veg';
export type UrgencyLevel = 'LOW' | 'MEDIUM' | 'HIGH';
export type ListingStatus = 'pending' | 'picked' | 'delivered' | 'under_review' | 'canceled';

export interface FoodListing {
  id: string;
  restaurantName: string;
  quantity: number;
  foodType: FoodType;
  location: { lat: number; lng: number };
  timestamp: string;
  urgency: UrgencyLevel;
  status: ListingStatus;
  assignedVolunteer?: string;
  donorUid: string;
  imageUrl?: string;
  flag?: string;
  estimatedArrival?: string;
  dropoffPhotoUrl?: string; // Delivery photo proof
  packagingIntact?: boolean;
  temperatureSafe?: boolean;
  cancellationReason?: string;
  currentLocation?: { lat: number; lng: number };
  lastUpdated?: string;
  // NGO Feedback
  feedback?: {
    mealsServed: number;
    leftover: number;
    comment?: string;
  };
}

export interface ScheduledDonation {
  id: string;
  donorId: string;
  expectedQuantity: number;
  timeSlot: string; // e.g., "18:00-20:00"
  foodType: FoodType;
  days: string[]; // e.g., ["Monday", "Wednesday"]
}

export interface Volunteer {
  id: string;
  name: string;
  location: { lat: number; lng: number };
  available: boolean;
  capacity: number;
  vehicleType: VehicleType;
}
