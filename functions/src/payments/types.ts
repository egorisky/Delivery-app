/**
 * Domain types for PayMe marketplace (J5 escrow, Sellers, split capture).
 * Firestore field names are suggestions — align when wiring.
 */

/** Standard envelope for PayMe-backed callables */
export type PaymentCallableResult<T> =
  | ({ ok: true } & T)
  | { ok: false; errorCode: string; message: string };

// --- 1) Escrow — J5 (tokenize + delayed capture hold) before driver approval ---

export interface EscrowJ5Input {
  deliveryId: string;
  /** Amount in agorot (ILS) or smallest unit for currency */
  amountCents: number;
  currency: string;
  senderUid: string;
  /**
   * Card / payment method token from PayMe client SDK (future mobile phase).
   * Server uses this to open the J5 hold via REST.
   */
  paymePaymentMethodToken?: string;
}

export interface EscrowJ5Success {
  /** Persist on `deliveries/{id}` e.g. `paymeJ5TransactionId` */
  paymeJ5TransactionId: string;
  /** PayMe status for the hold */
  status: 'j5_authorized' | 'pending' | 'requires_action';
  /** Optional redirect / hosted flow URL if PayMe returns one */
  paymeRedirectUrl?: string;
}

// --- 2) Driver — Seller (sub-merchant) creation ---

export interface SellerOnboardingInput {
  driverUid: string;
  returnUrl: string;
  refreshUrl: string;
  /** Optional KYC / business fields per PayMe Seller API */
  contactEmail?: string;
  contactPhone?: string;
}

export interface SellerOnboardingSuccess {
  /** Persist on `profiles/{driverUid}` as `paymeSellerId` */
  paymeSellerId: string;
  paymeOnboardingUrl?: string;
  paymeRequestId?: string;
}

// --- 3) Finalize — capture J5 + split (platform fee + driver seller) ---

export interface FinalizeCaptureSplitInput {
  deliveryId: string;
  paymeJ5TransactionId: string;
  /** Sub-merchant receiving the driver portion of the split */
  driverPaymeSellerId: string;
  platformFeeCents: number;
  currency: string;
}

export interface FinalizeCaptureSplitSuccess {
  captured: boolean;
  paymeCaptureId?: string;
  paymeSplitPaymentId?: string;
}

// --- 4) Rescue — 3-way split: Platform + Driver A + Driver B ---

export interface RescueThreeWayInput {
  deliveryId: string;
  /** Total gross to allocate (e.g. captured J5 amount in cents) */
  totalGrossCents: number;
  currency: string;
  /** Platform take in cents (remainder goes to driver pool) */
  platformFeeCents: number;
  paymeSellerIdDriverA: string;
  paymeSellerIdDriverB: string;
  driverAUid: string;
  driverBUid: string;
  /**
   * Relative split of the *driver pool* (after platform fee), e.g. 0.5 / 0.5.
   * Need not sum to 1 here — normalized server-side.
   */
  driverPoolWeightA: number;
  driverPoolWeightB: number;
  /** When true, also run PayMe execute stub (same callable) */
  runExecute?: boolean;
  /** Required when runExecute — J5 / parent transaction to split after capture */
  paymeJ5TransactionId?: string;
}

export interface RescueThreeWayPlan {
  deliveryId: string;
  currency: string;
  totalGrossCents: number;
  platformCents: number;
  driverPoolCents: number;
  driverA: { uid: string; paymeSellerId: string; amountCents: number };
  driverB: { uid: string; paymeSellerId: string; amountCents: number };
  roundingAdjustmentCents: number;
}

export interface RescueThreeWayExecuteSuccess {
  paymeSplitId?: string;
  paymeReferences?: string[];
}
