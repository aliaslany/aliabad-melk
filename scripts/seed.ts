import { eq } from "drizzle-orm";
import { createDb } from "../src/db";
import {
  agencies,
  agencyMembers,
  agencySettings,
  dealTypes,
  featureDefinitions,
  formFieldDefinitions,
  formSchemaRules,
  listingSources,
  locations,
  plans,
  propertyTypes,
  roles,
  smsTemplates,
  systemSettings,
  userRoles,
  users,
} from "../src/db/schema";
import { normalizeIranMobile } from "../src/lib/persian";

const connectionString =
  process.env.DATABASE_MIGRATION_URL ??
  process.env.DATABASE_URL ??
  "postgres://localhost:5432/aliabadmelk_dev";

async function seed() {
  const { client, db } = createDb(connectionString, 2);
  try {
    console.log("Seeding Aliabad Melk baseline reference data...");

    // 1. Core RBAC Roles
    const roleSeeds = [
      { code: "CENTRAL_ADMIN", nameFa: "مدیریت مرکزی", description: "مدیریت زیرساخت، تأیید دفاتر و نظارت کلان" },
      { code: "SUPPORT", nameFa: "پشتیبانی", description: "پشتیبانی و پیگیری شکایات" },
      { code: "CUSTOMER", nameFa: "مشتری", description: "ثبت و پیگیری فایل یا درخواست ملکی" },
      { code: "AGENCY_MANAGER", nameFa: "مدیر دفتر املاک", description: "مدیریت کامل فضای کاری اختصاصی دفتر" },
      { code: "AGENT", nameFa: "مشاور املاک", description: "مشاهده و پیگیری صرفاً پرونده‌های ارجاع‌شده" },
    ];
    for (const r of roleSeeds) {
      await db.insert(roles).values(r).onConflictDoNothing({ target: roles.code });
    }

    // 2. Default internal agency: «علی‌آباد ملک» (first & default option in public intake)
    await db
      .insert(agencies)
      .values({
        slug: "aliabad-melk",
        nameFa: "علی‌آباد ملک",
        managerName: "مدیریت مرکزی",
        status: "APPROVED",
        isCentralDefault: true,
        isPublishedPublicly: true,
        publicBio: "دفتر مرکزی سامانه علی‌آباد ملک — انتخاب پیش‌فرض مشتریان برای ثبت فایل و درخواست ملکی.",
        verifiedAt: new Date(),
      })
      .onConflictDoNothing({ target: agencies.slug });

    const [centralAgency] = await db
      .select()
      .from(agencies)
      .where(eq(agencies.slug, "aliabad-melk"));

    if (centralAgency) {
      await db
        .insert(agencySettings)
        .values({ agencyId: centralAgency.id })
        .onConflictDoNothing({ target: agencySettings.agencyId });
    }

    // Optional bootstrap central admin from env (never hardcode personal phone numbers in public repo)
    const adminPhoneRaw = process.env.SEED_CENTRAL_ADMIN_PHONE;
    if (adminPhoneRaw) {
      const adminPhone = normalizeIranMobile(adminPhoneRaw);
      if (!adminPhone) {
        throw new Error(`Invalid SEED_CENTRAL_ADMIN_PHONE: ${adminPhoneRaw}`);
      }
      await db
        .insert(users)
        .values({
          phone: adminPhone,
          fullName: process.env.SEED_CENTRAL_ADMIN_NAME ?? "مدیریت مرکزی علی‌آباد ملک",
          phoneVerifiedAt: new Date(),
        })
        .onConflictDoNothing({ target: users.phone });

      const [adminUser] = await db.select().from(users).where(eq(users.phone, adminPhone));
      const [centralAdminRole] = await db
        .select()
        .from(roles)
        .where(eq(roles.code, "CENTRAL_ADMIN"));

      if (adminUser && centralAdminRole) {
        await db
          .insert(userRoles)
          .values({ userId: adminUser.id, roleId: centralAdminRole.id })
          .onConflictDoNothing();
      }
      if (adminUser && centralAgency) {
        await db
          .insert(agencyMembers)
          .values({
            agencyId: centralAgency.id,
            userId: adminUser.id,
            role: "AGENCY_MANAGER",
            titleFa: "مدیر مرکزی",
          })
          .onConflictDoNothing();
      }
    }

    // 3. Locations Hierarchy (Golestan -> Aliabad Katoul County -> City / Villages / Summer Areas)
    await db
      .insert(locations)
      .values({ slug: "golestan", nameFa: "استان گلستان", kind: "PROVINCE", sortOrder: 1 })
      .onConflictDoNothing({ target: locations.slug });
    const [golestan] = await db.select().from(locations).where(eq(locations.slug, "golestan"));

    await db
      .insert(locations)
      .values({
        slug: "aliabad-katoul-county",
        nameFa: "شهرستان علی‌آباد کتول",
        kind: "COUNTY",
        parentId: golestan?.id,
        sortOrder: 1,
      })
      .onConflictDoNothing({ target: locations.slug });
    const [county] = await db
      .select()
      .from(locations)
      .where(eq(locations.slug, "aliabad-katoul-county"));

    await db
      .insert(locations)
      .values([
        {
          slug: "aliabad-katoul-city",
          nameFa: "شهر علی‌آباد کتول",
          aliasesJson: ["علی آباد", "علی‌آباد", "مرکز شهر", "مرکزی"],
          kind: "CITY",
          parentId: county?.id,
          latitude: 36.9089,
          longitude: 54.8689,
          sortOrder: 1,
        },
        {
          slug: "aliabad-villages",
          nameFa: "روستاهای اطراف علی‌آباد کتول",
          aliasesJson: ["روستا", "حومه"],
          kind: "VILLAGE",
          parentId: county?.id,
          latitude: 36.892,
          longitude: 54.885,
          sortOrder: 2,
        },
        {
          slug: "aliabad-summer-areas",
          nameFa: "مناطق ییلاقی و کوهپایه‌ای",
          aliasesJson: ["ییلاق", "کوهپایه", "جنگلی", "کبودوال"],
          kind: "SUMMER_AREA",
          parentId: county?.id,
          latitude: 36.866,
          longitude: 54.892,
          sortOrder: 3,
        },
        {
          slug: "kabudval-road",
          nameFa: "بلوار / مسیر کبودوال",
          aliasesJson: ["کبودوال", "آبشار کبودوال", "کمربندی جنوبی"],
          kind: "NEIGHBORHOOD",
          parentId: county?.id,
          latitude: 36.876,
          longitude: 54.888,
          sortOrder: 4,
        },
        {
          slug: "jannat-park-area",
          nameFa: "محدوده پارک جنگلی و شهرک جنت",
          aliasesJson: ["پارک", "شهرک جنت", "مزرعه"],
          kind: "NEIGHBORHOOD",
          parentId: county?.id,
          latitude: 36.905,
          longitude: 54.861,
          sortOrder: 5,
        },
        {
          slug: "mazraeh-katoul",
          nameFa: "مزرعه کتول",
          aliasesJson: ["مزرعه", "مزرعه‌کتول"],
          kind: "CITY",
          parentId: county?.id,
          latitude: 36.893,
          longitude: 54.828,
          sortOrder: 6,
        },
        {
          slug: "fazelabad",
          nameFa: "فاضل‌آباد",
          aliasesJson: ["فاضل آباد"],
          kind: "CITY",
          parentId: county?.id,
          latitude: 36.898,
          longitude: 54.749,
          sortOrder: 7,
        },
        {
          slug: "sangdevin",
          nameFa: "سنگدوین",
          aliasesJson: ["سنگ دوین"],
          kind: "CITY",
          parentId: county?.id,
          latitude: 36.849,
          longitude: 54.819,
          sortOrder: 8,
        },
        {
          slug: "zarringol",
          nameFa: "زرین‌گل",
          aliasesJson: ["زرین گل", "دهنه زرین‌گل"],
          kind: "SUMMER_AREA",
          parentId: county?.id,
          latitude: 36.826,
          longitude: 54.961,
          sortOrder: 9,
        },
        {
          slug: "afra-takhteh",
          nameFa: "افراتخته",
          aliasesJson: ["افرا تخته"],
          kind: "SUMMER_AREA",
          parentId: county?.id,
          latitude: 36.774,
          longitude: 54.954,
          sortOrder: 10,
        },
      ])
      .onConflictDoNothing({ target: locations.slug });

    // 4. Deal Types (Article 9)
    const dealTypeSeeds = [
      { code: "SALE", nameFa: "فروش", direction: "OFFER", sortOrder: 1 },
      { code: "BUY", nameFa: "خرید", direction: "REQUEST", sortOrder: 2 },
      { code: "MORTGAGE", nameFa: "رهن", direction: "BOTH", sortOrder: 3 },
      { code: "RENT", nameFa: "اجاره", direction: "BOTH", sortOrder: 4 },
      { code: "PARTNERSHIP", nameFa: "مشارکت در ساخت", direction: "BOTH", sortOrder: 5 },
      { code: "PRESALE", nameFa: "پیش‌فروش", direction: "OFFER", sortOrder: 6 },
      { code: "PREBUY", nameFa: "پیش‌خرید", direction: "REQUEST", sortOrder: 7 },
      { code: "BARTER", nameFa: "تهاتر", direction: "BOTH", sortOrder: 8 },
      { code: "EXCHANGE", nameFa: "معاوضه", direction: "BOTH", sortOrder: 9 },
      { code: "INVESTMENT", nameFa: "سرمایه‌گذاری ملکی", direction: "BOTH", sortOrder: 10 },
      { code: "OTHER", nameFa: "سایر درخواست‌ها", direction: "BOTH", sortOrder: 99 },
    ];
    for (const dt of dealTypeSeeds) {
      await db.insert(dealTypes).values(dt).onConflictDoNothing({ target: dealTypes.code });
    }

    // 5. Property Types (Article 10)
    const propertyTypeSeeds = [
      { code: "RESIDENTIAL_LAND", nameFa: "زمین مسکونی", category: "LAND", sortOrder: 1 },
      { code: "AGRICULTURAL_LAND", nameFa: "زمین کشاورزی", category: "AGRICULTURAL", sortOrder: 2 },
      { code: "GARDEN", nameFa: "باغ", category: "AGRICULTURAL", sortOrder: 3 },
      { code: "VILLA", nameFa: "ویلا", category: "RESIDENTIAL", sortOrder: 4 },
      { code: "URBAN_HOUSE", nameFa: "خانه شهری", category: "RESIDENTIAL", sortOrder: 5 },
      { code: "RURAL_HOUSE", nameFa: "خانه روستایی", category: "RESIDENTIAL", sortOrder: 6 },
      { code: "APARTMENT", nameFa: "آپارتمان", category: "RESIDENTIAL", sortOrder: 7 },
      { code: "COMMERCIAL_UNIT", nameFa: "واحد تجاری", category: "COMMERCIAL", sortOrder: 8 },
      { code: "OFFICE_UNIT", nameFa: "واحد اداری", category: "COMMERCIAL", sortOrder: 9 },
      { code: "INDUSTRIAL_PROPERTY", nameFa: "ملک صنعتی", category: "INDUSTRIAL", sortOrder: 10 },
      { code: "WAREHOUSE", nameFa: "سوله", category: "INDUSTRIAL", sortOrder: 11 },
      { code: "WORKSHOP", nameFa: "کارگاه", category: "INDUSTRIAL", sortOrder: 12 },
      { code: "INDUSTRIAL_LAND", nameFa: "زمین صنعتی", category: "LAND", sortOrder: 13 },
      { code: "OTHER", nameFa: "سایر املاک", category: "OTHER", sortOrder: 99 },
    ];
    for (const pt of propertyTypeSeeds) {
      await db.insert(propertyTypes).values(pt).onConflictDoNothing({ target: propertyTypes.code });
    }

    // 6. Common Features
    const featureSeeds = [
      { code: "PARKING", nameFa: "پارکینگ", valueType: "BOOLEAN", appliesToCategoriesJson: ["RESIDENTIAL", "COMMERCIAL"], sortOrder: 1 },
      { code: "ELEVATOR", nameFa: "آسانسور", valueType: "BOOLEAN", appliesToCategoriesJson: ["RESIDENTIAL", "COMMERCIAL"], sortOrder: 2 },
      { code: "STORAGE", nameFa: "انباری", valueType: "BOOLEAN", appliesToCategoriesJson: ["RESIDENTIAL", "COMMERCIAL"], sortOrder: 3 },
      { code: "BALCONY", nameFa: "بالکن", valueType: "BOOLEAN", appliesToCategoriesJson: ["RESIDENTIAL"], sortOrder: 4 },
      { code: "WATER_WELL", nameFa: "چاه آب", valueType: "BOOLEAN", appliesToCategoriesJson: ["AGRICULTURAL", "LAND"], sortOrder: 5 },
      { code: "FENCE", nameFa: "دیوارکشی / فنس", valueType: "BOOLEAN", appliesToCategoriesJson: ["AGRICULTURAL", "LAND"], sortOrder: 6 },
      { code: "THREE_PHASE_POWER", nameFa: "برق سه‌فاز", valueType: "BOOLEAN", appliesToCategoriesJson: ["INDUSTRIAL", "AGRICULTURAL"], sortOrder: 7 },
    ];
    for (const f of featureSeeds) {
      await db
        .insert(featureDefinitions)
        .values(f)
        .onConflictDoNothing({ target: featureDefinitions.code });
    }

    // 7. Listing Sources
    const sourceSeeds = [
      { code: "OWNER_DIRECT", nameFa: "مراجعه مستقیم مالک" },
      { code: "PUBLIC_REQUEST", nameFa: "فرم عمومی علی‌آباد ملک" },
      { code: "AGENCY_BANK", nameFa: "بانک فایل داخلی دفتر" },
      { code: "DIVAR", nameFa: "دیوار" },
      { code: "SHEYPOOR", nameFa: "شیپور" },
      { code: "REFERRAL", nameFa: "معرفی" },
      { code: "OTHER", nameFa: "سایر منابع" },
    ];
    for (const s of sourceSeeds) {
      await db.insert(listingSources).values(s).onConflictDoNothing({ target: listingSources.code });
    }

    // 8. Default Plans (free initial pilot per Article 41)
    const planSeeds = [
      {
        code: "FREE_PILOT",
        nameFa: "طرح رایگان پایلوت",
        priceMonthlyToman: 0,
        limitsJson: { maxMembers: 10, maxListings: 500, monthlySmsQuota: 500 },
      },
      {
        code: "BASIC",
        nameFa: "اشتراک پایه",
        priceMonthlyToman: 0,
        limitsJson: { maxMembers: 5, maxListings: 300, monthlySmsQuota: 300 },
      },
      {
        code: "PRO",
        nameFa: "اشتراک حرفه‌ای",
        priceMonthlyToman: 0,
        limitsJson: { maxMembers: 20, maxListings: 2000, monthlySmsQuota: 1500 },
      },
      {
        code: "ADVANCED",
        nameFa: "اشتراک پیشرفته",
        priceMonthlyToman: 0,
        limitsJson: { maxMembers: 50, maxListings: 10000, monthlySmsQuota: 5000 },
      },
    ];
    for (const p of planSeeds) {
      await db.insert(plans).values(p).onConflictDoNothing({ target: plans.code });
    }

    // 9. System Settings (including confirmed admin toggles & disabled referral fee rate)
    const settingSeeds = [
      {
        key: "transfer_selective_fields_enabled",
        valueJson: true,
        description: "امکان انتخاب بخش‌ها و مدارک توسط مشتری با چک‌باکس هنگام انتقال پرونده به دفتر دیگر",
      },
      {
        key: "rejection_reason_mode",
        valueJson: "required",
        description: "وضعیت ثبت دلیل رد درخواست توسط دفتر: optional | required | disabled (پیش‌فرض مطابق فلوچارت: required)",
      },
      {
        key: "handling_duration_anchor",
        valueJson: "OFFICE_ACCEPTED_AT",
        description: "مبنای شروع مدت رسیدگی پس از تأیید دفتر: OFFICE_ACCEPTED_AT | DURATION_SELECTED_AT",
      },
      {
        key: "pre_handling_expiry_reminder_hours",
        valueJson: 24,
        description: "فاصله زمانی (ساعت) ارسال پیامک یادآوری پیش از پایان مدت رسیدگی",
      },
      {
        key: "pre_sla_warning_hours_default",
        valueJson: 4,
        description: "فاصله زمانی (ساعت) ارسال هشدار پیش از پایان مهلت ۲۴ ساعته به دفتر",
      },
      {
        key: "sms_retry_max_attempts",
        valueJson: 3,
        description: "حداکثر دفعات تلاش مجدد برای ارسال پیامک‌های ناموفق موقت",
      },
      {
        key: "sms_retry_backoff_minutes",
        valueJson: [2, 10, 30],
        description: "فاصله زمانی (دقیقه) بین تلاش‌های مجدد ارسال پیامک",
      },
      {
        key: "max_attachments_per_case",
        valueJson: 10,
        description: "حداکثر تعداد تصویر و مدرک پیوست برای هر پرونده",
      },
      {
        key: "referral_commission_enabled",
        valueJson: false,
        description: "غیرفعال تا زمان تعیین تکلیف نهایی نرخ حق‌الزحمه معرفی مؤثر (۰.۳٪ یا ۳٪)",
      },
      {
        key: "referral_commission_rate_bps",
        valueJson: { status: "UNDECIDED", rateBps: null },
        description: "نرخ حق‌الزحمه به basis points (مثلاً 30 برای 0.3% یا 300 برای 3%). تا تأیید نهایی null باقی بماند.",
      },
      {
        key: "agency_verification_required_docs",
        valueJson: ["جواز کسب معتبر", "پروانه تخصصی املاک", "مدرک هویتی مدیر دفتر"],
        description: "فهرست مدارک پیشنهادی برای احراز هویت دفاتر املاک",
      },
      {
        key: "default_response_sla_hours",
        valueJson: 24,
        description: "مهلت رسمی پاسخ‌گویی دفتر (ساعت تقویمی ۲۴/۷)",
      },
      {
        key: "approved_duration_reminder_hours",
        valueJson: 24,
        description: "یادآوری خودکار به مشتری برای انتخاب مدت رسیدگی پس از تأیید دفتر (ساعت)",
      },
      {
        key: "approved_duration_expiry_hours",
        valueJson: 72,
        description: "بایگانی خودکار پرونده تأییدشده در صورت عدم انتخاب مدت رسیدگی توسط مشتری (ساعت)",
      },
      {
        key: "needs_revision_reminder_hours",
        valueJson: 24,
        description: "یادآوری خودکار به مشتری برای ارسال اصلاحات در وضعیت نیازمند اصلاح (ساعت)",
      },
      {
        key: "needs_revision_expiry_hours",
        valueJson: 168,
        description: "بایگانی خودکار پرونده در وضعیت نیازمند اصلاح پس از عدم اقدام مشتری (ساعت؛ پیش‌فرض ۷ روز)",
      },
    ];
    for (const s of settingSeeds) {
      await db.insert(systemSettings).values(s).onConflictDoNothing({ target: systemSettings.key });
    }

    // 10. Melipayamak System SMS Templates (OTP + 11 Article 32 lifecycle events)
    const smsTemplateSeeds = [
      {
        eventCode: "OTP_LOGIN",
        nameFa: "کد تأیید ورود (OTP)",
        bodyPreviewFa: "کد ورود شما به سامانه علی‌آباد ملک: {0}",
        paramOrderJson: ["otp_code"],
      },
      {
        eventCode: "REQUEST_SUBMITTED",
        nameFa: "ثبت موفق درخواست",
        bodyPreviewFa: "درخواست شما با کد پیگیری {0} در علی‌آباد ملک ثبت شد.",
        paramOrderJson: ["tracking_code"],
      },
      {
        eventCode: "REQUEST_SENT_TO_AGENCY",
        nameFa: "ارسال درخواست به دفتر",
        bodyPreviewFa: "پرونده جدید {0} به دفتر شما ارسال شد. مهلت پاسخ رسمی: ۲۴ ساعت.",
        paramOrderJson: ["tracking_code"],
      },
      {
        eventCode: "CASE_RESPONSE_DEADLINE_SOON",
        nameFa: "نزدیک شدن به پایان مهلت پاسخ‌گویی",
        bodyPreviewFa: "یادآوری: کمتر از {1} ساعت از مهلت پاسخ به پرونده {0} باقی مانده است.",
        paramOrderJson: ["tracking_code", "hours_left"],
      },
      {
        eventCode: "CASE_NO_RESPONSE",
        nameFa: "عدم پاسخ دفتر در ۲۴ ساعت",
        bodyPreviewFa: "دفتر {1} در مهلت ۲۴ ساعته به پرونده {0} پاسخ نداد. می‌توانید دفتر دیگری انتخاب کنید.",
        paramOrderJson: ["tracking_code", "agency_name"],
      },
      {
        eventCode: "CASE_ACCEPTED",
        nameFa: "تأیید درخواست توسط دفتر",
        bodyPreviewFa: "پرونده {0} توسط دفتر {1} تأیید شد. مدت رسیدگی از هم‌اکنون آغاز شد.",
        paramOrderJson: ["tracking_code", "agency_name"],
      },
      {
        eventCode: "CASE_REJECTED",
        nameFa: "رد درخواست توسط دفتر",
        bodyPreviewFa: "پرونده {0} توسط دفتر {1} رد شد. برای انتخاب دفتر جدید به پنل مراجعه کنید.",
        paramOrderJson: ["tracking_code", "agency_name"],
      },
      {
        eventCode: "CASE_EXPIRING_SOON",
        nameFa: "نزدیک شدن به پایان مدت رسیدگی",
        bodyPreviewFa: "یادآوری: ۲۴ ساعت تا پایان مدت رسیدگی پرونده {0} باقی مانده است.",
        paramOrderJson: ["tracking_code"],
      },
      {
        eventCode: "CASE_EXPIRED",
        nameFa: "پایان مدت رسیدگی",
        bodyPreviewFa: "مدت رسیدگی پرونده {0} به پایان رسید. برای تمدید، خاتمه یا انتقال وارد پنل شوید.",
        paramOrderJson: ["tracking_code"],
      },
      {
        eventCode: "CASE_TRANSFERRED",
        nameFa: "انتقال پرونده",
        bodyPreviewFa: "پرونده {0} با تصمیم شما به دفتر {1} منتقل شد و دسترسی دفتر قبلی لغو گردید.",
        paramOrderJson: ["tracking_code", "new_agency_name"],
      },
      {
        eventCode: "CASE_RENEWED",
        nameFa: "تمدید پرونده",
        bodyPreviewFa: "مدت رسیدگی پرونده {0} تا تاریخ {1} تمدید شد.",
        paramOrderJson: ["tracking_code", "new_expiry_jalali"],
      },
      {
        eventCode: "CASE_STATUS_CHANGED",
        nameFa: "تغییر وضعیت مهم",
        bodyPreviewFa: "وضعیت پرونده {0} به «{1}» تغییر یافت.",
        paramOrderJson: ["tracking_code", "status_fa"],
      },
      {
        eventCode: "CASE_NEEDS_REVISION",
        nameFa: "درخواست اصلاح پرونده توسط دفتر",
        bodyPreviewFa: "پرونده {0} توسط دفتر {1} نیازمند اصلاح است. لطفاً وارد پنل شوید.",
        paramOrderJson: ["tracking_code", "agency_name"],
      },
      {
        eventCode: "CASE_DURATION_REQUIRED",
        nameFa: "تعیین مدت رسیدگی پس از تأیید",
        bodyPreviewFa: "پرونده {0} تأیید شد. برای آغاز پیگیری، مدت رسیدگی را در پنل انتخاب کنید.",
        paramOrderJson: ["tracking_code"],
      },
      {
        eventCode: "CASE_VERSION_APPROVED",
        nameFa: "تأیید ویرایش نسخه پرونده",
        bodyPreviewFa: "نسخه جدید پرونده {0} توسط دفتر {1} تأیید و جایگزین شد.",
        paramOrderJson: ["tracking_code", "agency_name"],
      },
      {
        eventCode: "CASE_VERSION_REJECTED",
        nameFa: "رد ویرایش نسخه پرونده",
        bodyPreviewFa: "ویرایش جدید پرونده {0} رد شد و نسخه تأییدشده قبلی معتبر باقی ماند.",
        paramOrderJson: ["tracking_code"],
      },
    ];
    for (const t of smsTemplateSeeds) {
      await db
        .insert(smsTemplates)
        .values(t)
        .onConflictDoNothing({ target: smsTemplates.eventCode });
    }

    // 11. Config-driven 3-factor Form Field Definitions & Rules (Guide PDF Section 3)
    const fieldDefs = [
      // Core shared / property physical fields
      { code: "title", labelFa: "عنوان خلاصه پرونده", placeholderFa: "مثلاً: آپارتمان ۱۲۰ متری نوساز", inputType: "TEXT" as const, sectionKey: "PROPERTY", storageTarget: "COLUMN", sortOrder: 1 },
      { code: "areaSqm", labelFa: "متراژ / مساحت", unitFa: "متر مربع", inputType: "NUMBER" as const, sectionKey: "PROPERTY", storageTarget: "COLUMN", validationJson: { min: 1, max: 10000000 }, sortOrder: 5 },
      { code: "landAreaSqm", labelFa: "مساحت زمین", unitFa: "متر مربع", inputType: "NUMBER" as const, sectionKey: "PROPERTY", storageTarget: "PAYLOAD", validationJson: { min: 1 }, sortOrder: 6 },
      { code: "hallAreaSqm", labelFa: "مساحت سالن / سوله", unitFa: "متر مربع", inputType: "NUMBER" as const, sectionKey: "PROPERTY", storageTarget: "PAYLOAD", validationJson: { min: 1 }, sortOrder: 7 },
      { code: "hasBuilding", labelFa: "دارای بنا / ساختمان؟", inputType: "BOOLEAN" as const, sectionKey: "PROPERTY", storageTarget: "PAYLOAD", sortOrder: 10 },
      { code: "buildingAreaSqm", labelFa: "زیربنای ساختمان", unitFa: "متر مربع", inputType: "NUMBER" as const, sectionKey: "PROPERTY", storageTarget: "PAYLOAD", validationJson: { min: 1 }, sortOrder: 11 },
      { code: "rooms", labelFa: "تعداد اتاق", inputType: "NUMBER" as const, sectionKey: "PROPERTY", storageTarget: "PAYLOAD", validationJson: { min: 0, max: 50 }, sortOrder: 12 },
      { code: "floorNumber", labelFa: "طبقه واحد", inputType: "NUMBER" as const, sectionKey: "PROPERTY", storageTarget: "PAYLOAD", validationJson: { min: -2, max: 60 }, sortOrder: 13 },
      { code: "totalFloors", labelFa: "تعداد طبقات ساختمان", inputType: "NUMBER" as const, sectionKey: "PROPERTY", storageTarget: "PAYLOAD", validationJson: { min: 1, max: 60 }, sortOrder: 14 },
      { code: "buildYearJalali", labelFa: "سال ساخت (شمسی)", placeholderFa: "مثلاً 1402", inputType: "NUMBER" as const, sectionKey: "PROPERTY", storageTarget: "PAYLOAD", validationJson: { min: 1300, max: 1410 }, sortOrder: 15 },
      { code: "usageType", labelFa: "نوع کاربری", placeholderFa: "کشاورزی / باغی / مسکونی / تجاری / صنعتی", inputType: "TEXT" as const, sectionKey: "PROPERTY", storageTarget: "PAYLOAD", sortOrder: 16 },
      { code: "zoningStatus", labelFa: "وضعیت بافت", inputType: "SELECT" as const, sectionKey: "PROPERTY", storageTarget: "PAYLOAD", optionsJson: [{ value: "INSIDE_FABRIC", labelFa: "داخل بافت" }, { value: "EDGE_FABRIC", labelFa: "حاشیه بافت" }, { value: "OUTSIDE_FABRIC", labelFa: "خارج از بافت" }, { value: "UNKNOWN", labelFa: "نامشخص" }], sortOrder: 17 },
      { code: "waterWell", labelFa: "وضعیت آب / چاه", placeholderFa: "چاه عمیق / حقابه / بدون آب", inputType: "TEXT" as const, sectionKey: "PROPERTY", storageTarget: "PAYLOAD", sortOrder: 18 },
      { code: "accessType", labelFa: "وضعیت دسترسی", placeholderFa: "آسفالت / شوسه / خاکی", inputType: "TEXT" as const, sectionKey: "PROPERTY", storageTarget: "PAYLOAD", sortOrder: 19 },
      { code: "deedStatus", labelFa: "وضعیت سند", placeholderFa: "تک‌برگ / قولنامه‌ای / مشاع / نسق", inputType: "TEXT" as const, sectionKey: "PROPERTY", storageTarget: "COLUMN", sortOrder: 20 },
      { code: "frontageMeters", labelFa: "بَر ملک", unitFa: "متر", inputType: "NUMBER" as const, sectionKey: "PROPERTY", storageTarget: "PAYLOAD", validationJson: { min: 0.5, step: 0.1 }, sortOrder: 21 },
      { code: "shopfrontWidthMeters", labelFa: "عرض دهنه", unitFa: "متر", inputType: "NUMBER" as const, sectionKey: "PROPERTY", storageTarget: "PAYLOAD", validationJson: { min: 0.5, step: 0.1 }, sortOrder: 22 },
      { code: "positionType", labelFa: "موقعیت ملک تجاری", placeholderFa: "بر اصلی / نبش / پاساژ / فرعی", inputType: "TEXT" as const, sectionKey: "PROPERTY", storageTarget: "PAYLOAD", sortOrder: 23 },
      { code: "ceilingHeightMeters", labelFa: "ارتفاع سقف", unitFa: "متر", inputType: "NUMBER" as const, sectionKey: "PROPERTY", storageTarget: "PAYLOAD", validationJson: { min: 2, step: 0.1 }, sortOrder: 24 },
      { code: "industrialPower", labelFa: "برق صنعتی / آمپر", placeholderFa: "سه‌فاز ۵۰ آمپر / بدون برق صنعتی", inputType: "TEXT" as const, sectionKey: "PROPERTY", storageTarget: "PAYLOAD", sortOrder: 25 },
      { code: "hasCrane", labelFa: "دارای جرثقیل سقفی", inputType: "BOOLEAN" as const, sectionKey: "PROPERTY", storageTarget: "PAYLOAD", sortOrder: 26 },
      { code: "heavyTruckAccess", labelFa: "دسترسی ماشین سنگین", inputType: "BOOLEAN" as const, sectionKey: "PROPERTY", storageTarget: "PAYLOAD", sortOrder: 27 },
      { code: "hasElevator", labelFa: "آسانسور", inputType: "BOOLEAN" as const, sectionKey: "PROPERTY", storageTarget: "PAYLOAD", sortOrder: 28 },
      { code: "hasParking", labelFa: "پارکینگ", inputType: "BOOLEAN" as const, sectionKey: "PROPERTY", storageTarget: "PAYLOAD", sortOrder: 29 },
      { code: "hasStorage", labelFa: "انباری", inputType: "BOOLEAN" as const, sectionKey: "PROPERTY", storageTarget: "PAYLOAD", sortOrder: 30 },
      { code: "commercialAmenities", labelFa: "امکانات تجاری", placeholderFa: "آب، برق، گاز، سرویس بهداشتی، شیشه سکوریت", inputType: "TEXT" as const, sectionKey: "PROPERTY", storageTarget: "PAYLOAD", sortOrder: 31 },
      // Deal / role fields
      { code: "priceTotalToman", labelFa: "قیمت پیشنهادی کل", unitFa: "تومان", inputType: "MONEY_TOMAN" as const, sectionKey: "DEAL", storageTarget: "COLUMN", sortOrder: 40 },
      { code: "discountFlexibility", labelFa: "میزان تخفیف / انعطاف", placeholderFa: "قابل مذاکره / مقطوع / تا ۵٪", inputType: "TEXT" as const, sectionKey: "DEAL", storageTarget: "PAYLOAD", sortOrder: 41 },
      { code: "paymentTerms", labelFa: "شرایط / نوع پرداخت", placeholderFa: "نقدی / اقساط / چک / وام", inputType: "TEXT" as const, sectionKey: "DEAL", storageTarget: "PAYLOAD", sortOrder: 42 },
      { code: "deliveryTime", labelFa: "زمان تحویل / تخلیه", placeholderFa: "فوری / یک ماه بعد از قرارداد", inputType: "TEXT" as const, sectionKey: "DEAL", storageTarget: "PAYLOAD", sortOrder: 43 },
      { code: "openToBarterOrPartnership", labelFa: "آمادگی تهاتر یا مشارکت", inputType: "BOOLEAN" as const, sectionKey: "DEAL", storageTarget: "PAYLOAD", sortOrder: 44 },
      { code: "budgetMaxToman", labelFa: "سقف بودجه خرید", unitFa: "تومان", inputType: "MONEY_TOMAN" as const, sectionKey: "DEAL", storageTarget: "CRITERIA", sortOrder: 45 },
      { code: "minAreaSqm", labelFa: "حداقل متراژ مورد نیاز", unitFa: "متر مربع", inputType: "NUMBER" as const, sectionKey: "DEAL", storageTarget: "CRITERIA", sortOrder: 46 },
      { code: "maxAreaSqm", labelFa: "حداکثر متراژ مورد نیاز", unitFa: "متر مربع", inputType: "NUMBER" as const, sectionKey: "DEAL", storageTarget: "CRITERIA", sortOrder: 47 },
      { code: "purchaseUrgency", labelFa: "فوریت خرید", inputType: "SELECT" as const, sectionKey: "DEAL", storageTarget: "PAYLOAD", optionsJson: [{ value: "URGENT", labelFa: "فوری" }, { value: "NORMAL", labelFa: "عادی" }, { value: "FLEXIBLE", labelFa: "فرصت‌دار / سرمایه‌گذاری" }], sortOrder: 48 },
      { code: "depositToman", labelFa: "مبلغ / سقف ودیعه (رهن)", unitFa: "تومان", inputType: "MONEY_TOMAN" as const, sectionKey: "DEAL", storageTarget: "COLUMN", sortOrder: 49 },
      { code: "monthlyRentToman", labelFa: "مبلغ / سقف اجاره ماهانه", unitFa: "تومان", inputType: "MONEY_TOMAN" as const, sectionKey: "DEAL", storageTarget: "COLUMN", sortOrder: 50 },
      { code: "convertibleDeposit", labelFa: "قابلیت تبدیل رهن و اجاره", inputType: "BOOLEAN" as const, sectionKey: "DEAL", storageTarget: "PAYLOAD", sortOrder: 51 },
      { code: "contractDurationMonths", labelFa: "مدت قرارداد (ماه)", unitFa: "ماه", inputType: "NUMBER" as const, sectionKey: "DEAL", storageTarget: "PAYLOAD", validationJson: { min: 1, max: 120 }, sortOrder: 52 },
      { code: "moveInDate", labelFa: "زمان جابه‌جایی موردنظر", placeholderFa: "فوری / اول ماه آینده", inputType: "TEXT" as const, sectionKey: "DEAL", storageTarget: "PAYLOAD", sortOrder: 53 },
      { code: "contributionDetails", labelFa: "آورده‌ها و دارایی قابل ارائه", inputType: "TEXTAREA" as const, sectionKey: "DEAL", storageTarget: "PAYLOAD", sortOrder: 54 },
      { code: "assetValueToman", labelFa: "ارزش تقریبی دارایی", unitFa: "تومان", inputType: "MONEY_TOMAN" as const, sectionKey: "DEAL", storageTarget: "PAYLOAD", sortOrder: 55 },
      { code: "expectedShare", labelFa: "سهم مورد انتظار", placeholderFa: "مثلاً ۵۰/۵۰ یا ۴۵٪ مالک", inputType: "TEXT" as const, sectionKey: "DEAL", storageTarget: "PAYLOAD", sortOrder: 56 },
      { code: "cashDifferenceToman", labelFa: "مابه‌التفاوت نقدی", unitFa: "تومان", inputType: "MONEY_TOMAN" as const, sectionKey: "DEAL", storageTarget: "PAYLOAD", sortOrder: 57 },
      { code: "agreementTerms", labelFa: "شرایط توافق", inputType: "TEXTAREA" as const, sectionKey: "DEAL", storageTarget: "PAYLOAD", sortOrder: 58 },
      { code: "description", labelFa: "توضیحات تکمیلی", inputType: "TEXTAREA" as const, sectionKey: "DEAL", storageTarget: "COLUMN", sortOrder: 60 },
      // Private / encrypted
      { code: "exactAddress", labelFa: "نشانی دقیق (محرمانه و رمزنگاری‌شده)", inputType: "TEXT" as const, sectionKey: "PRIVATE", storageTarget: "ENCRYPTED", sortOrder: 70 },
      { code: "ownerContact", labelFa: "شماره تماس جایگزین / مالک (محرمانه)", inputType: "TEXT" as const, sectionKey: "PRIVATE", storageTarget: "ENCRYPTED", sortOrder: 71 },
    ];
    for (const f of fieldDefs) {
      await db
        .insert(formFieldDefinitions)
        .values(f)
        .onConflictDoNothing({ target: formFieldDefinitions.code });
    }

    const schemaRules: Array<{
      recordKind: string;
      dealTypeCode: string;
      propertyTypeCode: string;
      fieldCode: string;
      isRequired: boolean;
      conditionJson?: { field: string; equals: string | number | boolean } | null;
      sortOrder: number;
    }> = [
      // Always included
      { recordKind: "BOTH", dealTypeCode: "*", propertyTypeCode: "*", fieldCode: "title", isRequired: true, sortOrder: 1 },
      { recordKind: "BOTH", dealTypeCode: "*", propertyTypeCode: "*", fieldCode: "description", isRequired: false, sortOrder: 90 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "*", propertyTypeCode: "*", fieldCode: "exactAddress", isRequired: false, sortOrder: 95 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "*", propertyTypeCode: "*", fieldCode: "ownerContact", isRequired: false, sortOrder: 96 },

      // Agricultural land (with conditional building fields!)
      { recordKind: "PROPERTY_FILE", dealTypeCode: "*", propertyTypeCode: "AGRICULTURAL_LAND", fieldCode: "areaSqm", isRequired: true, sortOrder: 10 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "*", propertyTypeCode: "AGRICULTURAL_LAND", fieldCode: "usageType", isRequired: true, sortOrder: 11 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "*", propertyTypeCode: "AGRICULTURAL_LAND", fieldCode: "waterWell", isRequired: false, sortOrder: 12 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "*", propertyTypeCode: "AGRICULTURAL_LAND", fieldCode: "accessType", isRequired: false, sortOrder: 13 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "*", propertyTypeCode: "AGRICULTURAL_LAND", fieldCode: "deedStatus", isRequired: true, sortOrder: 14 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "*", propertyTypeCode: "AGRICULTURAL_LAND", fieldCode: "zoningStatus", isRequired: false, sortOrder: 15 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "*", propertyTypeCode: "AGRICULTURAL_LAND", fieldCode: "hasBuilding", isRequired: false, sortOrder: 16 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "*", propertyTypeCode: "AGRICULTURAL_LAND", fieldCode: "rooms", isRequired: false, conditionJson: { field: "hasBuilding", equals: true }, sortOrder: 17 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "*", propertyTypeCode: "AGRICULTURAL_LAND", fieldCode: "buildingAreaSqm", isRequired: false, conditionJson: { field: "hasBuilding", equals: true }, sortOrder: 18 },

      // Apartment
      { recordKind: "PROPERTY_FILE", dealTypeCode: "*", propertyTypeCode: "APARTMENT", fieldCode: "areaSqm", isRequired: true, sortOrder: 10 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "*", propertyTypeCode: "APARTMENT", fieldCode: "rooms", isRequired: true, sortOrder: 11 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "*", propertyTypeCode: "APARTMENT", fieldCode: "floorNumber", isRequired: true, sortOrder: 12 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "*", propertyTypeCode: "APARTMENT", fieldCode: "totalFloors", isRequired: false, sortOrder: 13 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "*", propertyTypeCode: "APARTMENT", fieldCode: "buildYearJalali", isRequired: false, sortOrder: 14 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "*", propertyTypeCode: "APARTMENT", fieldCode: "hasElevator", isRequired: false, sortOrder: 15 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "*", propertyTypeCode: "APARTMENT", fieldCode: "hasParking", isRequired: false, sortOrder: 16 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "*", propertyTypeCode: "APARTMENT", fieldCode: "hasStorage", isRequired: false, sortOrder: 17 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "*", propertyTypeCode: "APARTMENT", fieldCode: "deedStatus", isRequired: false, sortOrder: 18 },

      // Commercial Unit / Shop
      { recordKind: "PROPERTY_FILE", dealTypeCode: "*", propertyTypeCode: "COMMERCIAL_UNIT", fieldCode: "areaSqm", isRequired: true, sortOrder: 10 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "*", propertyTypeCode: "COMMERCIAL_UNIT", fieldCode: "shopfrontWidthMeters", isRequired: false, sortOrder: 11 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "*", propertyTypeCode: "COMMERCIAL_UNIT", fieldCode: "frontageMeters", isRequired: false, sortOrder: 12 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "*", propertyTypeCode: "COMMERCIAL_UNIT", fieldCode: "positionType", isRequired: false, sortOrder: 13 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "*", propertyTypeCode: "COMMERCIAL_UNIT", fieldCode: "usageType", isRequired: false, sortOrder: 14 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "*", propertyTypeCode: "COMMERCIAL_UNIT", fieldCode: "commercialAmenities", isRequired: false, sortOrder: 15 },

      // Industrial Warehouse / Shed
      { recordKind: "PROPERTY_FILE", dealTypeCode: "*", propertyTypeCode: "WAREHOUSE", fieldCode: "landAreaSqm", isRequired: true, sortOrder: 10 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "*", propertyTypeCode: "WAREHOUSE", fieldCode: "hallAreaSqm", isRequired: true, sortOrder: 11 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "*", propertyTypeCode: "WAREHOUSE", fieldCode: "ceilingHeightMeters", isRequired: false, sortOrder: 12 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "*", propertyTypeCode: "WAREHOUSE", fieldCode: "industrialPower", isRequired: false, sortOrder: 13 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "*", propertyTypeCode: "WAREHOUSE", fieldCode: "hasCrane", isRequired: false, sortOrder: 14 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "*", propertyTypeCode: "WAREHOUSE", fieldCode: "heavyTruckAccess", isRequired: false, sortOrder: 15 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "*", propertyTypeCode: "WAREHOUSE", fieldCode: "usageType", isRequired: false, sortOrder: 16 },

      // Generic residential land / villa / house fallbacks
      { recordKind: "PROPERTY_FILE", dealTypeCode: "*", propertyTypeCode: "RESIDENTIAL_LAND", fieldCode: "areaSqm", isRequired: true, sortOrder: 10 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "*", propertyTypeCode: "RESIDENTIAL_LAND", fieldCode: "frontageMeters", isRequired: false, sortOrder: 11 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "*", propertyTypeCode: "RESIDENTIAL_LAND", fieldCode: "zoningStatus", isRequired: false, sortOrder: 12 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "*", propertyTypeCode: "RESIDENTIAL_LAND", fieldCode: "deedStatus", isRequired: false, sortOrder: 13 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "*", propertyTypeCode: "VILLA", fieldCode: "landAreaSqm", isRequired: true, sortOrder: 10 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "*", propertyTypeCode: "VILLA", fieldCode: "buildingAreaSqm", isRequired: false, sortOrder: 11 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "*", propertyTypeCode: "VILLA", fieldCode: "rooms", isRequired: false, sortOrder: 12 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "*", propertyTypeCode: "VILLA", fieldCode: "buildYearJalali", isRequired: false, sortOrder: 13 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "*", propertyTypeCode: "VILLA", fieldCode: "deedStatus", isRequired: false, sortOrder: 14 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "*", propertyTypeCode: "GARDEN", fieldCode: "areaSqm", isRequired: true, sortOrder: 10 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "*", propertyTypeCode: "GARDEN", fieldCode: "waterWell", isRequired: false, sortOrder: 11 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "*", propertyTypeCode: "GARDEN", fieldCode: "deedStatus", isRequired: false, sortOrder: 12 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "*", propertyTypeCode: "GARDEN", fieldCode: "hasBuilding", isRequired: false, sortOrder: 13 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "*", propertyTypeCode: "GARDEN", fieldCode: "rooms", isRequired: false, conditionJson: { field: "hasBuilding", equals: true }, sortOrder: 14 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "*", propertyTypeCode: "GARDEN", fieldCode: "buildingAreaSqm", isRequired: false, conditionJson: { field: "hasBuilding", equals: true }, sortOrder: 15 },

      // Deal / role specific rules (Seller, Buyer, Landlord, Tenant, Partnership, Barter)
      { recordKind: "PROPERTY_FILE", dealTypeCode: "SALE", propertyTypeCode: "*", fieldCode: "priceTotalToman", isRequired: true, sortOrder: 50 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "SALE", propertyTypeCode: "*", fieldCode: "discountFlexibility", isRequired: false, sortOrder: 51 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "SALE", propertyTypeCode: "*", fieldCode: "paymentTerms", isRequired: false, sortOrder: 52 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "SALE", propertyTypeCode: "*", fieldCode: "deliveryTime", isRequired: false, sortOrder: 53 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "SALE", propertyTypeCode: "*", fieldCode: "openToBarterOrPartnership", isRequired: false, sortOrder: 54 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "PRESALE", propertyTypeCode: "*", fieldCode: "priceTotalToman", isRequired: true, sortOrder: 50 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "PRESALE", propertyTypeCode: "*", fieldCode: "paymentTerms", isRequired: false, sortOrder: 51 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "PRESALE", propertyTypeCode: "*", fieldCode: "deliveryTime", isRequired: false, sortOrder: 52 },

      { recordKind: "CLIENT_REQUEST", dealTypeCode: "BUY", propertyTypeCode: "*", fieldCode: "budgetMaxToman", isRequired: true, sortOrder: 50 },
      { recordKind: "CLIENT_REQUEST", dealTypeCode: "BUY", propertyTypeCode: "*", fieldCode: "minAreaSqm", isRequired: false, sortOrder: 51 },
      { recordKind: "CLIENT_REQUEST", dealTypeCode: "BUY", propertyTypeCode: "*", fieldCode: "maxAreaSqm", isRequired: false, sortOrder: 52 },
      { recordKind: "CLIENT_REQUEST", dealTypeCode: "BUY", propertyTypeCode: "*", fieldCode: "paymentTerms", isRequired: false, sortOrder: 53 },
      { recordKind: "CLIENT_REQUEST", dealTypeCode: "BUY", propertyTypeCode: "*", fieldCode: "purchaseUrgency", isRequired: false, sortOrder: 54 },

      { recordKind: "PROPERTY_FILE", dealTypeCode: "RENT", propertyTypeCode: "*", fieldCode: "depositToman", isRequired: true, sortOrder: 50 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "RENT", propertyTypeCode: "*", fieldCode: "monthlyRentToman", isRequired: true, sortOrder: 51 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "RENT", propertyTypeCode: "*", fieldCode: "convertibleDeposit", isRequired: false, sortOrder: 52 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "RENT", propertyTypeCode: "*", fieldCode: "contractDurationMonths", isRequired: false, sortOrder: 53 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "RENT", propertyTypeCode: "*", fieldCode: "deliveryTime", isRequired: false, sortOrder: 54 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "MORTGAGE", propertyTypeCode: "*", fieldCode: "depositToman", isRequired: true, sortOrder: 50 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "MORTGAGE", propertyTypeCode: "*", fieldCode: "convertibleDeposit", isRequired: false, sortOrder: 51 },
      { recordKind: "PROPERTY_FILE", dealTypeCode: "MORTGAGE", propertyTypeCode: "*", fieldCode: "contractDurationMonths", isRequired: false, sortOrder: 52 },

      { recordKind: "CLIENT_REQUEST", dealTypeCode: "RENT", propertyTypeCode: "*", fieldCode: "depositToman", isRequired: false, sortOrder: 50 },
      { recordKind: "CLIENT_REQUEST", dealTypeCode: "RENT", propertyTypeCode: "*", fieldCode: "monthlyRentToman", isRequired: false, sortOrder: 51 },
      { recordKind: "CLIENT_REQUEST", dealTypeCode: "RENT", propertyTypeCode: "*", fieldCode: "contractDurationMonths", isRequired: false, sortOrder: 52 },
      { recordKind: "CLIENT_REQUEST", dealTypeCode: "RENT", propertyTypeCode: "*", fieldCode: "moveInDate", isRequired: false, sortOrder: 53 },
      { recordKind: "CLIENT_REQUEST", dealTypeCode: "MORTGAGE", propertyTypeCode: "*", fieldCode: "depositToman", isRequired: true, sortOrder: 50 },
      { recordKind: "CLIENT_REQUEST", dealTypeCode: "MORTGAGE", propertyTypeCode: "*", fieldCode: "moveInDate", isRequired: false, sortOrder: 51 },

      { recordKind: "BOTH", dealTypeCode: "PARTNERSHIP", propertyTypeCode: "*", fieldCode: "contributionDetails", isRequired: true, sortOrder: 50 },
      { recordKind: "BOTH", dealTypeCode: "PARTNERSHIP", propertyTypeCode: "*", fieldCode: "assetValueToman", isRequired: false, sortOrder: 51 },
      { recordKind: "BOTH", dealTypeCode: "PARTNERSHIP", propertyTypeCode: "*", fieldCode: "expectedShare", isRequired: false, sortOrder: 52 },
      { recordKind: "BOTH", dealTypeCode: "PARTNERSHIP", propertyTypeCode: "*", fieldCode: "cashDifferenceToman", isRequired: false, sortOrder: 53 },
      { recordKind: "BOTH", dealTypeCode: "PARTNERSHIP", propertyTypeCode: "*", fieldCode: "agreementTerms", isRequired: false, sortOrder: 54 },

      { recordKind: "BOTH", dealTypeCode: "BARTER", propertyTypeCode: "*", fieldCode: "contributionDetails", isRequired: true, sortOrder: 50 },
      { recordKind: "BOTH", dealTypeCode: "BARTER", propertyTypeCode: "*", fieldCode: "assetValueToman", isRequired: false, sortOrder: 51 },
      { recordKind: "BOTH", dealTypeCode: "BARTER", propertyTypeCode: "*", fieldCode: "expectedShare", isRequired: false, sortOrder: 52 },
      { recordKind: "BOTH", dealTypeCode: "BARTER", propertyTypeCode: "*", fieldCode: "cashDifferenceToman", isRequired: false, sortOrder: 53 },
      { recordKind: "BOTH", dealTypeCode: "BARTER", propertyTypeCode: "*", fieldCode: "agreementTerms", isRequired: false, sortOrder: 54 },
    ];
    for (const r of schemaRules) {
      await db
        .insert(formSchemaRules)
        .values({ ...r, conditionJson: r.conditionJson ?? null })
        .onConflictDoNothing();
    }

    console.log("Seed completed successfully.");
  } finally {
    await client.end({ timeout: 5 });
  }
}

seed().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
