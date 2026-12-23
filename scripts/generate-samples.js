const fs = require("fs");
const path = require("path");
const sharp = require("sharp");

const SAMPLES_ROOT = path.resolve(__dirname, "..", "samples");
const CONTRACTS_DIR = path.join(SAMPLES_ROOT, "contracts");
const EXPECTED_DIR = path.join(SAMPLES_ROOT, "expected-json");

const SYNTHETIC_SAMPLES = [
    {
        slug: "01_bilingual_tenancy_contract",
        svg: `<svg xmlns="http://www.w3.org/2000/svg" width="1040" height="780">
  <rect width="100%" height="100%" fill="#ffffff"/>
  <rect x="30" y="28" width="980" height="724" rx="8" fill="#ffffff" stroke="#1e293b" stroke-width="2"/>
  <rect x="30" y="28" width="980" height="92" rx="8" fill="#eff6ff" stroke="#1e293b" stroke-width="2"/>
  <text x="64" y="72" font-family="Arial, sans-serif" font-size="26" font-weight="bold" fill="#0f172a">TENANCY CONTRACT</text>
  <text x="64" y="102" font-family="Arial, sans-serif" font-size="15" fill="#475569">Ajman / UAE Standard Lease (Synthetic Sample)</text>
  <text x="976" y="72" font-family="Tahoma, Arial, sans-serif" font-size="28" font-weight="bold" text-anchor="end" fill="#0f172a">عقد إيجار سكني</text>
  <text x="976" y="102" font-family="Tahoma, Arial, sans-serif" font-size="15" text-anchor="end" fill="#475569">نموذج عقد إيجار تجريبي افتراضي - الإمارات</text>

  <line x1="520" y1="140" x2="520" y2="675" stroke="#cbd5e1" stroke-width="1.5"/>
  <line x1="50" y1="215" x2="990" y2="215" stroke="#e2e8f0" stroke-width="1.2"/>
  <line x1="50" y1="290" x2="990" y2="290" stroke="#e2e8f0" stroke-width="1.2"/>
  <line x1="50" y1="365" x2="990" y2="365" stroke="#e2e8f0" stroke-width="1.2"/>
  <line x1="50" y1="455" x2="990" y2="455" stroke="#e2e8f0" stroke-width="1.2"/>
  <line x1="50" y1="535" x2="990" y2="535" stroke="#e2e8f0" stroke-width="1.2"/>
  <line x1="50" y1="615" x2="990" y2="615" stroke="#e2e8f0" stroke-width="1.2"/>

  <text x="64" y="184" font-family="Arial, sans-serif" font-size="18" font-weight="bold" fill="#334155">Contract No.:</text>
  <text x="235" y="184" font-family="Arial, sans-serif" font-size="19" fill="#0f172a">AJM-2027-104215</text>
  <text x="976" y="184" font-family="Tahoma, Arial, sans-serif" font-size="19" font-weight="bold" text-anchor="end" fill="#334155">رقم العقد</text>
  <text x="780" y="184" font-family="Arial, sans-serif" font-size="19" text-anchor="end" fill="#0f172a">AJM-2027-104215</text>

  <text x="64" y="260" font-family="Arial, sans-serif" font-size="18" font-weight="bold" fill="#334155">Landlord Name:</text>
  <text x="235" y="260" font-family="Arial, sans-serif" font-size="19" fill="#0f172a">Rashid Al Suwaidi</text>
  <text x="976" y="260" font-family="Tahoma, Arial, sans-serif" font-size="19" font-weight="bold" text-anchor="end" fill="#334155">اسم المؤجر</text>
  <text x="780" y="260" font-family="Tahoma, Arial, sans-serif" font-size="20" text-anchor="end" fill="#0f172a">راشد السويدي</text>

  <text x="64" y="335" font-family="Arial, sans-serif" font-size="18" font-weight="bold" fill="#334155">Tenant Name:</text>
  <text x="235" y="335" font-family="Arial, sans-serif" font-size="19" fill="#0f172a">Meera Krishnan</text>
  <text x="976" y="335" font-family="Tahoma, Arial, sans-serif" font-size="19" font-weight="bold" text-anchor="end" fill="#334155">اسم المستأجر</text>
  <text x="780" y="335" font-family="Tahoma, Arial, sans-serif" font-size="20" text-anchor="end" fill="#0f172a">ميرا كريشنان</text>

  <text x="64" y="412" font-family="Arial, sans-serif" font-size="18" font-weight="bold" fill="#334155">Property Address:</text>
  <text x="235" y="412" font-family="Arial, sans-serif" font-size="18" fill="#0f172a">Apt 512, Al Khor Tower 3,</text>
  <text x="235" y="438" font-family="Arial, sans-serif" font-size="18" fill="#0f172a">Ajman, UAE</text>
  <text x="976" y="412" font-family="Tahoma, Arial, sans-serif" font-size="19" font-weight="bold" text-anchor="end" fill="#334155">عنوان العقار</text>
  <text x="780" y="412" font-family="Tahoma, Arial, sans-serif" font-size="19" text-anchor="end" fill="#0f172a">شقة 512، برج الخور 3،</text>
  <text x="780" y="438" font-family="Tahoma, Arial, sans-serif" font-size="19" text-anchor="end" fill="#0f172a">عجمان، الإمارات</text>

  <text x="64" y="502" font-family="Arial, sans-serif" font-size="18" font-weight="bold" fill="#334155">Annual Rent:</text>
  <text x="235" y="502" font-family="Arial, sans-serif" font-size="19" fill="#0f172a">AED 42,000 / year</text>
  <text x="976" y="502" font-family="Tahoma, Arial, sans-serif" font-size="19" font-weight="bold" text-anchor="end" fill="#334155">الإيجار السنوي</text>
  <text x="780" y="502" font-family="Tahoma, Arial, sans-serif" font-size="19" text-anchor="end" fill="#0f172a">42,000 درهم إماراتي سنوياً</text>

  <text x="64" y="582" font-family="Arial, sans-serif" font-size="18" font-weight="bold" fill="#334155">Lease Start Date:</text>
  <text x="235" y="582" font-family="Arial, sans-serif" font-size="19" fill="#0f172a">2027-03-01</text>
  <text x="976" y="582" font-family="Tahoma, Arial, sans-serif" font-size="19" font-weight="bold" text-anchor="end" fill="#334155">تاريخ بداية العقد</text>
  <text x="780" y="582" font-family="Arial, sans-serif" font-size="19" text-anchor="end" fill="#0f172a">2027-03-01</text>

  <text x="64" y="655" font-family="Arial, sans-serif" font-size="18" font-weight="bold" fill="#334155">Lease End Date:</text>
  <text x="235" y="655" font-family="Arial, sans-serif" font-size="19" fill="#0f172a">2028-02-29</text>
  <text x="976" y="655" font-family="Tahoma, Arial, sans-serif" font-size="19" font-weight="bold" text-anchor="end" fill="#334155">تاريخ نهاية العقد</text>
  <text x="780" y="655" font-family="Arial, sans-serif" font-size="19" text-anchor="end" fill="#0f172a">2028-02-29</text>

  <text x="520" y="725" font-family="Arial, sans-serif" font-size="14" text-anchor="middle" fill="#64748b">SYNTHETIC TEST SAMPLE — FICTIONAL DATA STRICTLY FOR TECHNICAL EVALUATION</text>
</svg>`,
        expected: {
            document_type: "tenancy_contract",
            processing_time_ms: 0,
            extracted_fields: {
                contract_number: { value: "AJM-2027-104215", confidence: 1.0 },
                landlord_name_en: { value: "Rashid Al Suwaidi", confidence: 1.0 },
                landlord_name_ar: { value: "راشد السويدي", confidence: 1.0 },
                tenant_name_en: { value: "Meera Krishnan", confidence: 1.0 },
                tenant_name_ar: { value: "ميرا كريشنان", confidence: 1.0 },
                property_address_en: {
                    value: "Apt 512, Al Khor Tower 3, Ajman, UAE",
                    confidence: 1.0
                },
                property_address_ar: {
                    value: "شقة 512، برج الخور 3، عجمان، الإمارات",
                    confidence: 1.0
                },
                annual_rent_aed: { value: 42000, confidence: 1.0 },
                start_date: { value: "2027-03-01", confidence: 1.0 },
                end_date: { value: "2028-02-29", confidence: 1.0 },
                raw_arabic_text:
                    "عقد إيجار سكني نموذج عقد إيجار تجريبي افتراضي - الإمارات رقم العقد: AJM-2027-104215 اسم المؤجر: راشد السويدي اسم المستأجر: ميرا كريشنان عنوان العقار: شقة 512، برج الخور 3، عجمان، الإمارات الإيجار السنوي: 42,000 درهم إماراتي سنوياً تاريخ بداية العقد: 2027-03-01 تاريخ نهاية العقد: 2028-02-29",
                raw_english_text:
                    "TENANCY CONTRACT Ajman / UAE Standard Lease (Synthetic Sample) Contract No.: AJM-2027-104215 Landlord Name: Rashid Al Suwaidi Tenant Name: Meera Krishnan Property Address: Apt 512, Al Khor Tower 3, Ajman, UAE Annual Rent: AED 42,000 / year Lease Start Date: 2027-03-01 Lease End Date: 2028-02-29 SYNTHETIC TEST SAMPLE — FICTIONAL DATA STRICTLY FOR TECHNICAL EVALUATION"
            },
            warnings: []
        }
    },
    {
        slug: "02_arabic_dominant_tenancy_contract",
        svg: `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="720">
  <rect width="100%" height="100%" fill="#ffffff"/>
  <rect x="30" y="28" width="900" height="664" rx="8" fill="#ffffff" stroke="#1e293b" stroke-width="2"/>
  <rect x="30" y="28" width="900" height="90" rx="8" fill="#f8fafc" stroke="#1e293b" stroke-width="2"/>
  <text x="480" y="72" font-family="Tahoma, Arial, sans-serif" font-size="30" font-weight="bold" text-anchor="middle" fill="#0f172a">عقد إيجار سكني</text>
  <text x="480" y="102" font-family="Tahoma, Arial, sans-serif" font-size="16" text-anchor="middle" fill="#475569">إمارة الشارقة - نموذج اختبار تجريبي افتراضي</text>

  <text x="890" y="182" font-family="Tahoma, Arial, sans-serif" font-size="22" font-weight="bold" text-anchor="end" fill="#334155">رقم العقد</text>
  <text x="650" y="182" font-family="Arial, sans-serif" font-size="22" text-anchor="end" fill="#0f172a">SHJ-2027-209841</text>

  <text x="890" y="244" font-family="Tahoma, Arial, sans-serif" font-size="22" font-weight="bold" text-anchor="end" fill="#334155">اسم المؤجر</text>
  <text x="650" y="244" font-family="Tahoma, Arial, sans-serif" font-size="22" text-anchor="end" fill="#0f172a">فهد المزروعي</text>

  <text x="890" y="306" font-family="Tahoma, Arial, sans-serif" font-size="22" font-weight="bold" text-anchor="end" fill="#334155">اسم المستأجر</text>
  <text x="650" y="306" font-family="Tahoma, Arial, sans-serif" font-size="22" text-anchor="end" fill="#0f172a">ليلى الحسن</text>

  <text x="890" y="368" font-family="Tahoma, Arial, sans-serif" font-size="22" font-weight="bold" text-anchor="end" fill="#334155">عنوان العقار</text>
  <text x="650" y="368" font-family="Tahoma, Arial, sans-serif" font-size="22" text-anchor="end" fill="#0f172a">شقة 304، برج النخيل، الشارقة، الإمارات</text>

  <text x="890" y="430" font-family="Tahoma, Arial, sans-serif" font-size="22" font-weight="bold" text-anchor="end" fill="#334155">الإيجار السنوي</text>
  <text x="650" y="430" font-family="Tahoma, Arial, sans-serif" font-size="22" text-anchor="end" fill="#0f172a">48,000 درهم إماراتي سنوياً</text>

  <text x="890" y="492" font-family="Tahoma, Arial, sans-serif" font-size="22" font-weight="bold" text-anchor="end" fill="#334155">تاريخ بداية العقد</text>
  <text x="650" y="492" font-family="Arial, sans-serif" font-size="22" text-anchor="end" fill="#0f172a">2027-04-01</text>

  <text x="890" y="554" font-family="Tahoma, Arial, sans-serif" font-size="22" font-weight="bold" text-anchor="end" fill="#334155">تاريخ نهاية العقد</text>
  <text x="650" y="554" font-family="Arial, sans-serif" font-size="22" text-anchor="end" fill="#0f172a">2028-03-31</text>
  <text x="480" y="645" font-family="Tahoma, Arial, sans-serif" font-size="15" text-anchor="middle" fill="#64748b">نموذج تجريبي افتراضي لأغراض الاختبار البرمجي فقط - بيانات غير حقيقية</text>
</svg>`,
        expected: {
            document_type: "tenancy_contract",
            processing_time_ms: 0,
            extracted_fields: {
                contract_number: { value: "SHJ-2027-209841", confidence: 1.0 },
                landlord_name_en: { value: null, confidence: 0.0 },
                landlord_name_ar: { value: "فهد المزروعي", confidence: 1.0 },
                tenant_name_en: { value: null, confidence: 0.0 },
                tenant_name_ar: { value: "ليلى الحسن", confidence: 1.0 },
                property_address_en: { value: null, confidence: 0.0 },
                property_address_ar: {
                    value: "شقة 304، برج النخيل، الشارقة، الإمارات",
                    confidence: 1.0
                },
                annual_rent_aed: { value: 48000, confidence: 1.0 },
                start_date: { value: "2027-04-01", confidence: 1.0 },
                end_date: { value: "2028-03-31", confidence: 1.0 },
                raw_arabic_text:
                    "عقد إيجار سكني إمارة الشارقة - نموذج اختبار تجريبي افتراضي رقم العقد: SHJ-2027-209841 اسم المؤجر: فهد المزروعي اسم المستأجر: ليلى الحسن عنوان العقار: شقة 304، برج النخيل، الشارقة، الإمارات الإيجار السنوي: 48,000 درهم إماراتي سنوياً تاريخ بداية العقد: 2027-04-01 تاريخ نهاية العقد: 2028-03-31 نموذج تجريبي افتراضي لأغراض الاختبار البرمجي فقط - بيانات غير حقيقية",
                raw_english_text: ""
            },
            warnings: []
        }
    },
    {
        slug: "03_english_dominant_tenancy_contract",
        svg: `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="720">
  <rect width="100%" height="100%" fill="#ffffff"/>
  <rect x="30" y="28" width="900" height="664" rx="8" fill="#ffffff" stroke="#1e293b" stroke-width="2"/>
  <rect x="30" y="28" width="900" height="90" rx="8" fill="#f8fafc" stroke="#1e293b" stroke-width="2"/>
  <text x="480" y="72" font-family="Arial, sans-serif" font-size="28" font-weight="bold" text-anchor="middle" fill="#0f172a">RESIDENTIAL TENANCY CONTRACT</text>
  <text x="480" y="102" font-family="Arial, sans-serif" font-size="15" text-anchor="middle" fill="#475569">Dubai / UAE Synthetic Test Contract</text>

  <text x="72" y="182" font-family="Arial, sans-serif" font-size="21" fill="#0f172a">Contract Number: DXB-2027-318904</text>
  <text x="72" y="242" font-family="Arial, sans-serif" font-size="21" fill="#0f172a">Landlord Name: Nadia Mansour</text>
  <text x="72" y="302" font-family="Arial, sans-serif" font-size="21" fill="#0f172a">Tenant Name: Arjun Deshmukh</text>
  <text x="72" y="362" font-family="Arial, sans-serif" font-size="21" fill="#0f172a">Property Address: Unit 809, Creekside Residence, Dubai, UAE</text>
  <text x="72" y="422" font-family="Arial, sans-serif" font-size="21" fill="#0f172a">Annual Rent: AED 65,000 per year</text>
  <text x="72" y="462" font-family="Arial, sans-serif" font-size="17" fill="#475569">Refundable Security Deposit: AED 4,000 (not part of annual rent)</text>
  <text x="72" y="522" font-family="Arial, sans-serif" font-size="21" fill="#0f172a">Lease Start Date: 2027-05-01</text>
  <text x="72" y="582" font-family="Arial, sans-serif" font-size="21" fill="#0f172a">Lease End Date: 2028-04-30</text>
  <text x="480" y="655" font-family="Arial, sans-serif" font-size="14" text-anchor="middle" fill="#64748b">SYNTHETIC TEST SAMPLE — FICTIONAL DATA STRICTLY FOR TECHNICAL EVALUATION</text>
</svg>`,
        expected: {
            document_type: "tenancy_contract",
            processing_time_ms: 0,
            extracted_fields: {
                contract_number: { value: "DXB-2027-318904", confidence: 1.0 },
                landlord_name_en: { value: "Nadia Mansour", confidence: 1.0 },
                landlord_name_ar: { value: null, confidence: 0.0 },
                tenant_name_en: { value: "Arjun Deshmukh", confidence: 1.0 },
                tenant_name_ar: { value: null, confidence: 0.0 },
                property_address_en: {
                    value: "Unit 809, Creekside Residence, Dubai, UAE",
                    confidence: 1.0
                },
                property_address_ar: { value: null, confidence: 0.0 },
                annual_rent_aed: { value: 65000, confidence: 1.0 },
                start_date: { value: "2027-05-01", confidence: 1.0 },
                end_date: { value: "2028-04-30", confidence: 1.0 },
                raw_arabic_text: "",
                raw_english_text:
                    "RESIDENTIAL TENANCY CONTRACT Dubai / UAE Synthetic Test Contract Contract Number: DXB-2027-318904 Landlord Name: Nadia Mansour Tenant Name: Arjun Deshmukh Property Address: Unit 809, Creekside Residence, Dubai, UAE Annual Rent: AED 65,000 per year Refundable Security Deposit: AED 4,000 (not part of annual rent) Lease Start Date: 2027-05-01 Lease End Date: 2028-04-30 SYNTHETIC TEST SAMPLE — FICTIONAL DATA STRICTLY FOR TECHNICAL EVALUATION"
            },
            warnings: []
        }
    }
];

async function generateSamples() {
    fs.mkdirSync(CONTRACTS_DIR, { recursive: true });
    fs.mkdirSync(EXPECTED_DIR, { recursive: true });

    for (const item of SYNTHETIC_SAMPLES) {
        const pngBuffer = await sharp(Buffer.from(item.svg, "utf8"))
            .png({ compressionLevel: 9 })
            .toBuffer();

        const pngPath = path.join(CONTRACTS_DIR, `${item.slug}.png`);
        const expectedPath = path.join(EXPECTED_DIR, `${item.slug}.expected.json`);

        fs.writeFileSync(pngPath, pngBuffer);
        fs.writeFileSync(expectedPath, `${JSON.stringify(item.expected, null, 2)}\n`, "utf8");
        console.log(`Generated ${item.slug}.png (${pngBuffer.length} bytes) + expected JSON`);
    }
}

generateSamples().catch((err) => {
    console.error("Failed to generate samples:", err.message);
    process.exit(1);
});
