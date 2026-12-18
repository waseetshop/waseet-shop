# Waseet Check Engine — Technical Spike

هذه الحزمة معزولة عن واجهة وسيط شوب، وتثبت قبل بناء الواجهة:

- تشغيل الخلفية على Node.js 22+.
- تطبيع URL والسماح بـHTTP/HTTPS فقط.
- منع localhost والشبكات الخاصة وواجهات metadata والمنافذ غير المسموحة.
- حل DNS والتحقق من جميع الإجابات، ثم تثبيت عنوان IP في الاتصال لمنع DNS rebinding.
- إعادة تطبيق التحقق بعد كل تحويل، مع حد للتحويلات والوقت وحجم الاستجابة.
- عقد تكامل PageSpeed (Mobile Lab Data) وQStash.
- Schema أولي لـSupabase مع RLS مغلق افتراضيًا.

## التشغيل

```bash
cd services/waseet-check-engine
npm test
npm run spike -- https://www.waseet-shop.com/
```

نتيجة التشغيل الحقيقي تحفظ في `spike-result.json`. عدم وجود مفاتيح PageSpeed أو QStash يظهر كحالة `blocked` وليس نجاحًا وهميًا.

## قرار الـRuntime

الخدمة الخلفية تستهدف Node.js 22 LTS أو أحدث في خدمة مستقلة طويلة التشغيل أو Functions تدعم Node. لا توضع Safe Fetch داخل Cloudflare Worker الخاص بواجهة Vinext، لأن التحكم في DNS وتثبيت عنوان الاتصال والتحقق قبل فتح المقبس يحتاج Node networking APIs.
