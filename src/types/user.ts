export type VehicleType = 'SCOOTER' | 'CAR' | 'VAN' | 'TRUCK' | 'NONE';

export interface UserProfile {
  uid: string;
  role: 'sender' | 'driver' | 'receiver';
  accountType: 'personal' | 'business';
  fullNameOrCompany: string;
  phone: string;
  idNumber: string;
  updatedAt: number;
  createdAt: number;
  ratingSum: number;
  ratingCount: number;
  profileImageUrl?: string;
  vehicleType: VehicleType;
  completedDeliveries: number;
  averageRating: number;
  driver?: {
    vehicleType: VehicleType;
    maxWeightKg: number;
    licensePlate: string;
    capacityVolume: string;
    verificationStatus: 'pending' | 'verified' | 'rejected';
  };
}
