# Delivery App – Cloud Functions (FCM)

## Setup

1. **Link Firebase project** (if not already):
   ```bash
   cd ..
   firebase use your-actual-project-id
   ```
   Or edit `.firebaserc` and set `"default": "your-actual-project-id"`.

2. **Install dependencies**:
   ```bash
   npm install
   ```

3. **Deploy**:
   ```bash
   npm run deploy
   ```
   Or from project root: `firebase deploy --only functions`.

## Triggers

- **onNotificationCreated**: When a document is created in `notifications` (driver applies), the sender receives: "נהג מתעניין במשלוח" / "נהג מעוניין במשלוח שלך!..."
- **onDeliveryUpdated** (two cases):
  - When `deliveries` status becomes `in_progress`: the assigned driver receives "השולח אישר אותך!" / "השולח אישר את בקשתך..."
  - When `deliveries` status becomes `completed`: the **sender** receives "המשלוח נמסר בהצלחה!" / "המשלוח שלך הגיע ליעדו. היכנס לאפליקציה כדי לדרג את הנהג." (driver does not get this; they completed the delivery)

Ensure your Firebase project has the Blaze (pay-as-you-go) plan to use Cloud Functions.
