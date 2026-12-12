# UAT — สถานะและวิธีทำงาน

> **สรุป 4 ธ.ค. 2026:** `uat.aph-ita.co.th` **ยังไม่พร้อมทดสอบ** — ตอบเป็นหน้า default ของ Plesk
> (DNS ชี้ `203.146.252.149` เครื่องเดียวกับ `www` แล้ว แต่ยังไม่มีแอปผูกกับ sub-domain)
> ยังไม่มี PR/commit ใดถูก deploy ขึ้น UAT

| ไฟล์บน Google Drive | ใช้ทำอะไร |
| --- | --- |
| 📁 [โฟลเดอร์ APH Website — UAT](https://drive.google.com/drive/folders/1i9lIn5f-Lk6idNntaNaRNuPf02wzZbvX) | ที่เก็บทุกอย่างของ UAT (ชีต, เอกสาร, ภาพหน้าจอ) |
| 📊 [UAT Issues — APH Website (Google Sheet)](https://docs.google.com/spreadsheets/d/1x5Y2anszeVzBvfoYZ3i8-DJR4DnqACVBV1-tJeDAYvo/edit) | ทะเบียนปัญหา 15 รายการ — อัปเดตสถานะ/ผู้รับผิดชอบในชีตได้เลย (ต้นฉบับในรีโป: `docs/uat-issues.csv`) |
| 📄 [UAT — สถานะและกติกา (Google Doc)](https://docs.google.com/document/d/1BB4GgYYmHiO-2HUCAJbTUbGzbpOQ9eXBueO7b1Axvog/edit) | เอกสารนี้ (อ่าน/แชร์ให้ฝ่ายขายและลูกค้าได้) |

---

## 1. สถานะสภาพแวดล้อม

| URL | ตอบกลับ | ใช้ทดสอบได้หรือยัง |
| --- | --- | --- |
| `https://www.aph-ita.co.th` | WordPress (เว็บจริง) | — (ใช้อ้างอิงเทียบ) |
| `https://staging.aph-ita.co.th` | Plesk default page | ❌ ยัง |
| `https://uat.aph-ita.co.th` | Plesk default page | ❌ ยัง |
| `127.0.0.1:3000` (ในเครื่อง dev) | Nuxt พร้อมใช้งาน (snapshot ข้อมูล) | ✅ ใช้ทดสอบ UI ได้ |

ตรวจซ้ำได้ทุกเมื่อ:
```bash
npm run version -- --all        # ใครรัน commit ไหน / ยังไม่มีแอป
npm run urls -- --check         # 401 / noindex / 301 ถูกต้องไหม
```

---

## 2. ปัญหาที่เปิดอยู่ (สรุปจาก `docs/uat-issues.csv`)

| ระดับ | จำนวน | รายการสำคัญ |
| --- | --- | --- |
| Blocker | 3 | UAT-001 uat ไม่มีแอป · UAT-002 staging ไม่มีแอป · UAT-003 ยังไม่เลือกวิธีติดตั้งบน Plesk |
| High | 5 | UAT-004 ข้อมูลจริงยังไม่เข้า MariaDB · UAT-005 รูปยังไม่ครบ · UAT-006 GTM/GA ยังว่าง · UAT-007 ยังไม่ยืนยัน auth/noindex · UAT-010 parity ยังไม่รัน |
| Medium | 5 | UAT-008 my-account/wishlist/compare · UAT-009 ราคา 0 บาท · UAT-011 ซ้อม rollback · UAT-012 backup DB · UAT-013 TLS |
| Low | 2 | UAT-014 load test · UAT-015 หน้า plugin |

**เกณฑ์ผ่าน UAT (Go/No-Go)**
- [ ] Blocker = 0
- [ ] `npm run check:staging -- --url https://uat.aph-ita.co.th` ผ่านทุกข้อ
- [ ] `npm run parity -- --limit 400` → FAIL = 0, diff ≤ 5 %
- [ ] `npm run assets:verify` ผ่าน (รูปครบ)
- [ ] ปุ่ม/ลิงก์สำคัญกดได้จริง: ค้นหา, หมวด, สินค้า, ติดต่อ, LINE, โทร
- [ ] มือถือ (iOS/Android) ไม่มีเลย์เอาต์แตก
- [ ] ลูกค้า/ฝ่ายขายเซ็นรับ

---

## 3. วิธีทดสอบบนเครื่องตัวเองก่อน UAT จริง

```bash
npm install
npm run dev            # http://localhost:3000 (ข้อมูลจาก snapshot 207 สินค้า)
```

รายการที่ควรลอง (ใช้เป็น checklist เดียวกับ UAT):

| กลุ่ม | สิ่งที่ต้องลอง |
| --- | --- |
| หน้าแรก | hero 4 ช่อง, การ์ดหมวด 10 ใบ, โปรโมชัน, บริการ 3 ช่อง, สินค้าแนะนำ, ข่าวสาร |
| ค้นหา | พิมพ์ `xlr`, `ac3`, `dante` → มีผลลัพธ์, แบ่งหน้าได้ |
| หมวด | `/product-category/xlr/`, `/product-category/ethernet/xlrnet/` (มี `/` ปิดท้ายแบบ WordPress) |
| สินค้า | `/product/ac3fa/` → รูป, สเปก, ราคา, ปุ่มเพิ่มลงตะกร้า |
| ตะกร้า | เพิ่ม/ลบ/เปลี่ยนจำนวน → refresh แล้วยังอยู่ (localStorage) |
| ติดต่อ | ฟอร์มติดต่อ, เบอร์โทร, LINE, แผนที่ |
| บทความ | `/articles`, `/articles/<slug>` |
| SEO | `/sitemap.xml` (269 URL), `/robots.txt`, view-source ดู canonical |
| Legacy | `/?s=xlr` → 302 /search · `/?add-to-cart=11943` → หน้าสินค้า |

---

## 4. กติกาการแจ้งปัญหา (ให้ตรงกันทุกคน)

ทุกปัญหาต้องมี 7 อย่างนี้ ไม่งั้นแก้ไม่ได้:

1. **ID** — `UAT-xxx` (ใส่ในชีต)
2. **URL/หน้า** ที่เกิด (คัดลอกมาจาก address bar)
3. **อาการ** — เห็นอะไร (ถ้าได้ ใส่ภาพหน้าจอในโฟลเดอร์ Drive เดียวกัน)
4. **ขั้นตอนทำซ้ำ** — 1, 2, 3…
5. **ผลที่คาดหวัง** — ควรเป็นอย่างไร (อ้างอิงเว็บเดิมได้)
6. **ความรุนแรง** — `Blocker` (ทดสอบต่อไม่ได้) / `High` (ผู้ใช้จริงเจอแน่) / `Medium` / `Low`
7. **สภาพแวดล้อม** — UAT / staging / มือถือรุ่นอะไร / เบราว์เซอร์

> ภาพหน้าจอ: อัปโหลดเข้าโฟลเดอร์ **APH Website — UAT** แล้วใส่ชื่อไฟล์ในคอลัมน์หมายเหตุ

---

## 5. ลำดับที่ต้องทำก่อน UAT เปิดจริง

1. ตัดสินใจวิธีติดตั้ง (Plesk Node.js / Docker / VPS) — **UAT-003**
2. ติดตั้งแอปบน `uat.` + `staging.` — **UAT-001, UAT-002**
3. ตั้ง Basic Auth (staging) + noindex (ทั้งคู่) — **UAT-007**
4. ดึงข้อมูลจริง + รูป — **UAT-004, UAT-005**
5. รัน parity + check:staging เป็น gate — **UAT-010**
6. เปิดให้ฝ่ายขาย/ลูกค้าทดสอบ → เก็บปัญหาลงชีตทุกวัน
7. Blocker = 0 → ซ้อม rollback (**UAT-011**) → ตั้งวัน cut-over

---

## 6. การซิงก์ชีตกลับเข้ารีโป

ชีตบน Drive เป็นที่ทำงานของทีม — หลังปิดรอบ UAT ให้ export กลับมาเป็น `docs/uat-issues.csv`
(File → Download → CSV) แล้ว commit เพื่อเก็บประวัติไว้กับโค้ด:

```bash
mv ~/Downloads/UAT\ Issues*.csv docs/uat-issues.csv
git add docs/uat-issues.csv && git commit -m "docs(uat): sync issues $(date +%F)"
```
