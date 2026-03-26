# 🚚 DeliveryApp  
פלטפורמת לוגיסטיקה ומשלוחים מבוססת React Native ו-Firebase.  
האפליקציה מחברת בין **שולחים** לבין **נהגים/מובילים**, מאפשרת יצירת משלוחים עם מיקום מדויק, הצגה גיאוגרפית על מפה, וניהול תהליך ההובלה.

---

## 🎯 מטרת הפרויקט
לבנות תשתית scalable לאפליקציית משלוחים בסגנון *marketplace*:
- שולחים מפרסמים משלוח
- נהגים רואים משלוחים רלוונטיים על מפה
- בהמשך: התאמה חכמה, סטטוסים ומעקב

הפוקוס הנוכחי הוא **MVP יציב, מדויק גיאוגרפית, ונקי תשתיתית**.

---

## 📋 דרישות מוקדמות (Prerequisites)
לפני הרצת הפרויקט, וודא שמותקנים אצלך:
* Node.js (LTS)
* Android SDK & Emulator
* Java JDK 17
* **Firebase Android:** העתק את `google-services.json` מ-Firebase Console לתיקייה `android/app/`. הוסף את טביעת האצבע **SHA-1** של בניית ה-debug ב-[Firebase Console → Project Settings → Your apps]. בלי זה Firebase דוחה Auth ו-Firestore (כולל פרסום משלוח).

## 🧱 ארכיטקטורה כללית
- **Frontend**: React Native (CLI)
- **Backend / DB**: Firebase Firestore
- **Auth**: Firebase Authentication (Google Sign-In)
- **Maps & Geo**:
  - React Native Maps
  - Google Places API (Autocomplete + Place Details)
- **State & Flow**: מבוסס מסכים ו־Firestore (ללא Redux כרגע)

---

## ✅ מה כבר קיים (Current Features)

### אימות ומשתמשים
- Firebase Authentication
- התחברות עם Google
- יצירת פרופיל משתמש ב־Firestore
- הבחנה בין תפקידים: `sender` / `driver`

### משלוחים
- יצירת משלוח חדש
- שמירת נתוני משלוח מלאים ב־Firestore:
  - פרטי שולח
  - תיאור, משקל, מחיר, סוג חבילה
  - תאריך
- **בחירת מוצא ויעד באמצעות Google Places**
  - Autocomplete אמיתי
  - שמירת `placeId` + `lat/lng` לכל נקודה

### מפה
- תצוגת מפה לנהגים
- הצגת נקודות איסוף (`originLatLng`)
- תשתית מוכנה להוספת קווים, פילטרים ומרחקים

### ניווט
- React Navigation (Stack + Tabs)
- Splash → Login → Profile Setup → Main Tabs

---

## 🧪 מה בתהליך (In Progress)
- לוגיקת “נהג מתעניין במשלוח”
- חיבור בין נהג לשולח (interestedDrivers)
- שיפור מסך Home לפי סוג משתמש
- ניקוי קוד ושבלונות ישנות

---

## 🗺️ תכנון לשבוע הקרוב
> **עדכון שבועי – מתעדכן כל יום ראשון**

- [✅] מיקום אמיתי של יצירת משלוח.
- [ ] מיקום אמיתי של יצירת פרסום לשליח
- [ ] הצגת מרחק ו־ETA למשלוח
- [ ] הוספת Map preview למסך פרטי משלוח


---

## 🛠 Tech Stack
- **React Native (CLI)**
- **Firebase Firestore**
- **Firebase Authentication**
- **Google Places API (New)**
- **React Native Maps**
- **TypeScript**

---

## ⚙️ התקנה והרצה
```bash
git clone https://github.com/egorisky/Delivery-app.git
cd Delivery-app
npm install
npx react-native run-android

## Release Build
adb uninstall com.deliveryappworking
cd android
.\gradlew assembleRelease
.\gradlew installRelease
cd ..
npx react-native run-android --mode=release


### דרישות מוקדמות
- Node.js (LTS)
- Java JDK 17
- Android SDK + Emulator
- חשבון Firebase פעיל
- קובץ `google-services.json` בתיקייה:
