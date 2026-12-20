import { eq } from "drizzle-orm";
import { createDb } from "../src/db";
import {
  agencies,
  agencyMembers,
  agencySettings,
  dealTypes,
  featureDefinitions,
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
          kind: "CITY",
          parentId: county?.id,
          sortOrder: 1,
        },
        {
          slug: "aliabad-villages",
          nameFa: "روستاهای اطراف علی‌آباد کتول",
          kind: "VILLAGE",
          parentId: county?.id,
          sortOrder: 2,
        },
        {
          slug: "aliabad-summer-areas",
          nameFa: "مناطق ییلاقی و کوهپایه‌ای",
          kind: "SUMMER_AREA",
          parentId: county?.id,
          sortOrder: 3,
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
        valueJson: "optional",
        description: "وضعیت ثبت دلیل رد درخواست توسط دفتر: optional | required | disabled",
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
    ];
    for (const t of smsTemplateSeeds) {
      await db
        .insert(smsTemplates)
        .values(t)
        .onConflictDoNothing({ target: smsTemplates.eventCode });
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
