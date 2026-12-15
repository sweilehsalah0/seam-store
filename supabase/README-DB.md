# قاعدة البيانات الحالية

هذا التطبيق متوافق مع مخطط Supabase الموجود مسبقاً في مشروع SERAM-STORE: `categories`, `products`, `product_variants`, `product_images`, `orders`, `order_items`, `order_events`, `user_roles`، والدوال `is_admin()` و`place_order(jsonb)`.

لا تشغّل ملف الترحيل القديم الذي ينشئ `store_admins` أو `create_store_order`؛ فهو يخص مخططاً مختلفاً.

لتهيئة التصنيفات الخمسة في المتجر، افتح SQL Editor وشغّل `seed-categories.sql`.
