# StudyNear (çalışan sürüm: prototip tasarımı + gerçek sistem) – kurulum

1. **GitHub**: yeni repo aç, bu klasörün içindekileri yükle (index.html, app.js, style.css, firebase-config.js, api/, firestore.rules, package.json, vercel.json).
2. **Firebase** (console.firebase.google.com, Spark/ücretsiz): proje oluştur → Build > Authentication > Email/Password aç → Firestore Database oluştur → Rules sekmesine `firestore.rules` içeriğini yapıştır → Project settings > Web app ekle, config'i `firebase-config.js`'e yapıştır.
   Authentication > Settings > Authorized domains: Vercel adresini ve alan adını ekle.
3. **Vercel** (vercel.com, GitHub ile giriş): Import repo → Environment Variables:
   - `AI_API_KEY` = AI sağlayıcı anahtarı (Anthropic)
   - `FIREBASE_API_KEY` = firebase-config.js içindeki apiKey
   - (opsiyonel) `AI_MODEL`
   Deploy → her `git push` otomatik yayınlar.
4. **Alan adı**: Vercel > Settings > Domains > alan adını ekle, DNS kayıtlarını alan adı sağlayıcıda gir.
5. Test: okul e-postasıyla kayıt ol, doğrula, profil doldur, check-in yap, 2. hesapla istek gönder/kabul et.
