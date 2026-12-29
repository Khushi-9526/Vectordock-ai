import type { ParsedPage } from '../types/rag.ts';

export interface SampleDocumentSeed {
  id: string;
  filename: string;
  category: 'Financial Report' | 'Technical Manual' | 'Research Paper';
  summary: string;
  pages: ParsedPage[];
}

export const SAMPLE_DOCUMENTS: SampleDocumentSeed[] = [
  {
    id: 'apex-robotics-fy2025',
    filename: 'Apex_Robotics_FY2025_Annual_Report.pdf',
    category: 'Financial Report',
    summary: '4-page annual financial report with quarterly P&L, segment revenue breakdown, debt covenants, and FY26 capex guidance.',
    pages: [
      {
        pageNumber: 1,
        sectionTitle: 'Executive Summary & FY2025 Highlights',
        tableCount: 1,
        markdown: `# Apex Robotics Corp. — FY2025 Annual Financial Report

## 1. Executive Summary

Fiscal Year 2025 marked a structural inflection point for Apex Robotics Corp. (NASDAQ: APRX). Consolidated revenue reached **$1,184.6M**, an increase of **21.4% year-over-year (YoY)** compared to $975.8M in FY2024, driven primarily by warehouse palletizing automation deployments across North America and the DACH region.

Recurring software and predictive maintenance subscriptions (Apex FleetOS) expanded to **$246.2M** (20.8% of total revenue), lifting blended gross margin by **290 basis points** to **46.4%** for the full fiscal year.

### Consolidated Annual Performance (FY2023–FY2025)

| Metric | FY2023 | FY2024 | FY2025 | YoY Change |
| --- | ---: | ---: | ---: | ---: |
| Total Revenue ($M) | 812.4 | 975.8 | 1,184.6 | +21.4% |
| Gross Profit ($M) | 331.5 | 424.5 | 549.7 | +29.5% |
| Gross Margin (%) | 40.8% | 43.5% | 46.4% | +290 bps |
| R&D Operating Expense ($M) | 118.2 | 139.6 | 162.4 | +16.3% |
| Adjusted EBITDA ($M) | 88.4 | 109.7 | 142.8 | +30.2% |
| Free Cash Flow ($M) | 41.2 | 63.8 | 96.5 | +51.3% |

Management expects continued expansion in operating leverage as fourth-generation actuator assemblies scale in our Stuttgart and Monterrey facilities.`,
      },
      {
        pageNumber: 2,
        sectionTitle: 'Quarterly Revenue & Margin Progression',
        tableCount: 1,
        markdown: `## 2. Quarterly Financial Progression (FY2025)

Revenue accelerated sequentially through all four quarters of FY2025. Notably, **Q4 FY25** benefited from early fulfillment of multi-year logistics tenders and a lower BOM unit cost on our servo-drive controller board (revision **DRV-7C**).

### Quarterly Income & Margin Breakdown

| Quarter | Revenue ($M) | Hardware ($M) | FleetOS ARR ($M) | Gross Margin (%) | YoY Margin Delta |
| --- | ---: | ---: | ---: | ---: | ---: |
| Q1 FY25 | 258.4 | 204.6 | 53.8 | 44.1% | +180 bps |
| Q2 FY25 | 284.1 | 224.2 | 59.9 | 45.6% | +240 bps |
| Q3 FY25 | 301.9 | 237.4 | 64.5 | 47.0% | +310 bps |
| Q4 FY25 | 340.2 | 272.2 | 68.0 | 48.2% | +370 bps |

In **Q4 FY25**, gross margin reached **48.2%**, up **370 basis points YoY** from 44.5% in Q4 FY24. Service attachment rates for new industrial deployments crossed **78.4%**, up from 69.1% in the prior-year period.

Deferred revenue as of December 31, 2025 stood at **$189.4M**, providing approximately 7.4 months of contracted software visibility entering FY2026.`,
      },
      {
        pageNumber: 3,
        sectionTitle: 'Segment Revenue & Regional Breakdown',
        tableCount: 1,
        markdown: `## 3. Operating Segments & Geographic Mix

Apex Robotics operates three reportable segments: **Industrial Actuators**, **Autonomous Mobile Robots (AMR)**, and **FleetOS Cloud**.

### FY2025 Segment Performance

| Segment | FY2024 ($M) | FY2025 ($M) | Gross Margin (%) | Operating Income ($M) | Backlog ($M) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Industrial Actuators | 412.0 | 468.4 | 42.1% | 74.6 | 218.0 |
| Autonomous Mobile Robots (AMR) | 382.6 | 470.0 | 44.8% | 61.2 | 392.5 |
| FleetOS Cloud | 181.2 | 246.2 | 57.6% | 58.9 | 189.4 |
| Corporate & Eliminations | — | — | — | (51.9) | — |
| **Total Consolidated** | **975.8** | **1,184.6** | **46.4%** | **142.8** | **799.9** |

Geographically, North America accounted for **54.2%** of revenue ($642.1M), Europe/EMEA contributed **31.6%** ($374.3M), and APAC represented **14.2%** ($168.2M).

Customer concentration remained diversified: no single end customer represented more than **6.8%** of consolidated FY2025 revenue.`,
      },
      {
        pageNumber: 4,
        sectionTitle: 'Balance Sheet, Debt Covenants & FY2026 Outlook',
        tableCount: 0,
        markdown: `## 4. Liquidity, Debt Covenants & FY2026 Guidance

Cash, cash equivalents, and short-term marketable securities totaled **$312.4M** at year-end, compared to $228.9M at the close of FY2024. Total gross debt stood at **$299.8M**, primarily consisting of the 2029 Senior Secured Credit Facility (coupon SOFR + 215 bps).

### Covenant Compliance Summary

Under Section 7.11 of the Credit Agreement, Apex Robotics must maintain a Consolidated Net Leverage Ratio below **3.25x** and an Interest Coverage Ratio above **3.50x**. As of December 31, 2025, our actual **Net Leverage Ratio was 2.1x** (gross leverage 2.4x) and our **Interest Coverage Ratio was 8.9x**, leaving substantial headroom.

### FY2026 Capital Expenditure & Revenue Outlook

For FY2026, management guides consolidated revenue in the range of **$1,380M to $1,420M** (16.5%–19.9% YoY growth), consolidated gross margin of **47.5% to 48.5%**, and capital expenditures of **$54M to $62M** earmarked for automated calibration lines in Monterrey and solid-state encoder testing in Stuttgart.`,
      },
    ],
  },
  {
    id: 'hx-4000-manual',
    filename: 'HX-4000_Hydraulic_Controller_Manual.pdf',
    category: 'Technical Manual',
    summary: '4-page industrial service manual with torque tolerances, part numbers, seal kits, fault codes, and preventive maintenance.',
    pages: [
      {
        pageNumber: 1,
        sectionTitle: 'System Overview & Mechanical Specifications',
        tableCount: 1,
        markdown: `# HX-4000 Series Hydraulic Pump Controller — Service Manual

**Document Revision:** Rev 4.2 · **Applicable Models:** HX-4000-A1, HX-4000-B7, HX-4000-C2

## 1. System Architecture & Operating Envelope

The **HX-4000** closed-loop hydraulic pump controller regulates variable displacement axial piston pumps in high-cycle press, injection molding, and marine steering installations. All units integrate dual redundant pressure transducers and a CANopen / EtherCAT fieldbus interface.

### Model Variant Comparison Matrix

| Part Number | Max Pressure (bar) | Rated Flow (L/min) | Supply Voltage | IP Rating | Recommended Fluid |
| --- | ---: | ---: | --- | --- | --- |
| HX-4000-A1 | 280 bar | 145 L/min | 24 VDC | IP65 | ISO VG 46 |
| HX-4000-B7 | 350 bar | 210 L/min | 24 VDC / 48 VDC | IP67 | ISO VG 46 / VG 68 |
| HX-4000-C2 | 420 bar | 260 L/min | 48 VDC | IP67 | ISO VG 68 Synthetic |

**Safety Notice:** Depressurize the accumulator manifold completely (verify gauge reads < 0.5 bar) before loosening flange bolts or removing proportional valve cartridges.`,
      },
      {
        pageNumber: 2,
        sectionTitle: 'Mounting Fasteners & Torque Tolerance Schedule',
        tableCount: 1,
        markdown: `## 2. Mechanical Installation & Torque Specifications

Improper flange tightening is the leading cause of shaft-end weeping on **HX-4000-B7** high-pressure installations. Always tighten fasteners in an alternating star pattern using a calibrated digital torque wrench.

### Fastener Torque & Replacement Part Schedule

| Assembly Joint | Fastener Spec | Part Number | Torque Tolerance | Threadlocker |
| --- | --- | --- | --- | --- |
| Main Manifold Flange | M10 x 45 Grade 12.9 | P/N 8842-R3 | 42.5 ± 0.8 N·m | Loctite 243 |
| Housing End-Cap (B7) | M12 x 60 Grade 10.9 | P/N 8849-B7 | 74.0 ± 1.5 N·m | None (Dry) |
| Proportional Spool Cap | M8 x 30 Grade 10.9 | P/N 7104-S2 | 24.0 ± 0.5 N·m | Loctite 222 |
| Transducer Port Plug | G1/4 Hex Socket | P/N 5509-T1 | 18.5 ± 0.4 N·m | PTFE Paste |
| Viton Primary Seal Kit | 350-bar O-ring Set | SEAL-V4-VITON | Hand-seat + lube | ISO VG 46 Film |

For **HX-4000-B7**, verify housing flange flatness is within **0.03 mm** across diagonally opposite bolt bosses prior to installing **SEAL-V4-VITON**. Replace **P/N 8842-R3** bolts whenever stretched beyond 45.2 mm measured under-head.`,
      },
      {
        pageNumber: 3,
        sectionTitle: 'Diagnostic Fault Codes & Remediation',
        tableCount: 1,
        markdown: `## 3. Diagnostic Fault Codes & Troubleshooting

Faults are latched in non-volatile memory and reported over EtherCAT object **0x603F**. Critical pressure and thermal faults automatically drive proportional solenoid output to **0% duty** within **18 ms**.

### Active Fault Code Reference

| Fault Code | Condition Description | Trip Threshold | Latching | Required Remediation |
| --- | --- | --- | --- | --- |
| E-104 | Supply Voltage Undervoltage | < 19.2 VDC (200 ms) | Auto-clear | Inspect 24 VDC bus breaker & PSU ripple |
| E-212 | Suction Filter Differential High | ΔP > 1.8 bar | Latching | Replace cartridge **FLT-10MIC-88**; bleed air |
| E-407 | Case Drain Over-Temperature | > 88.0 °C | Latching | Verify oil cooler flow (> 18 L/min) & viscosity |
| E-519 | Feedback LVDT Open Circuit | Current < 2.5 mA | Latching | Check M12 Pin 3 harness; swap spool sensor |
| E-601 | Peak Pressure Relief Override | > 365 bar (B7) | Latching | Inspect relief poppet **P/N 9120-PR** for debris |

When fault **E-407** occurs on an **HX-4000-B7** unit, inspect the case-drain check valve for varnishing before resetting the controller. Repeated E-407 trips accelerate **SEAL-V4-VITON** elastomer hardening.`,
      },
      {
        pageNumber: 4,
        sectionTitle: 'Preventive Maintenance & Commissioning Checklist',
        tableCount: 0,
        markdown: `## 4. Preventive Maintenance Intervals & Fluid Cleanliness

To achieve the rated **24,000 operating hours** L10 bearing life, hydraulic fluid cleanliness must meet **ISO 4406 class 17/15/12** or cleaner during continuous production.

- **Every 500 Hours:** Inspect visual clogging indicator on **FLT-10MIC-88** return filter; verify zero weeping around the **P/N 8842-R3** flange perimeter; record idle case-drain temperature (target 42°C–62°C).
- **Every 2,000 Hours:** Collect oil sample for particle count, Karl Fischer water content (< 150 ppm), and TAN oxidation index; re-check electrical resistance across proportional solenoid coils (**3.8 Ω ± 0.2 Ω at 20°C**).
- **Every 6,000 Hours:** Perform full elastomeric overhaul using **SEAL-V4-VITON** kit (for B7/C2 variants); recalibrate LVDT zero offset using the FieldService Tool and confirm deadband within **±0.4%**.`,
      },
    ],
  },
  {
    id: 'solid-state-electrolyte-2025',
    filename: 'SolidState_Electrolyte_Thermal_Study_2025.pdf',
    category: 'Research Paper',
    summary: '4-page peer-reviewed battery materials study comparing Li6PS5Cl, LLZO, and LGPS conductivity, EIS spectra, and cycling retention.',
    pages: [
      {
        pageNumber: 1,
        sectionTitle: 'Abstract & Experimental Motivation',
        tableCount: 0,
        markdown: `# Thermal Stability and Ionic Transport in Argyrodite Solid-State Electrolytes

**Authors:** M. Takahashi, R. Lindqvist, S. Patel · *Journal of Electrochemical Systems*, Vol. 48 (2025)

## Abstract

We investigate the temperature-dependent ionic conductivity, activation energy (Ea), and interfacial degradation mechanisms of three candidate solid-state electrolytes (SSEs) for high-energy lithium-metal batteries: sulfide argyrodite **Li6PS5Cl**, garnet-type oxide **LLZO** (Li7La3Zr2O12), and **LGPS** (Li10GeP2S12).

Using cold-isostatic pressing (380 MPa) paired with **Electrochemical Impedance Spectroscopy (EIS)** and operando **X-Ray Diffraction (XRD)** from 20°C to 120°C, we demonstrate that chlorine-rich **Li6PS5Cl** achieves **4.8 mS/cm at 60°C** while retaining **91.2% capacity after 1,000 cycles** at 1C when stabilized with an ultrathin **LiF/Li3N** artificial solid electrolyte interphase (SEI).`,
      },
      {
        pageNumber: 2,
        sectionTitle: 'Ionic Conductivity & Activation Energy Benchmarks',
        tableCount: 1,
        markdown: `## 2. Temperature-Dependent Ionic Conductivity (EIS)

Symmetric stainless-steel blocking cells were equilibrated for 90 minutes at each temperature setpoint before acquiring **EIS** spectra between 7 MHz and 100 mHz with a 10 mV AC perturbation.

### Bulk Ionic Conductivity Across Candidate Electrolytes

| Material | Crystal Phase | 25°C (mS/cm) | 60°C (mS/cm) | 90°C (mS/cm) | Activation Energy (eV) | Relative Density |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Li6PS5Cl (As-sintered) | Cubic Argyrodite | 1.9 | 4.8 | 9.3 | 0.24 eV | 96.4% |
| Li6PS5Cl + 3% LiBr | Cubic Argyrodite | 2.6 | 6.1 | 11.4 | 0.21 eV | 97.1% |
| Al-doped LLZO | Cubic Garnet | 0.52 | 1.65 | 3.9 | 0.31 eV | 94.8% |
| LGPS | Tetragonal | 4.1 | 8.7 | 14.2 | 0.22 eV | 95.3% |

While **LGPS** exhibits the highest raw ionic conductivity (8.7 mS/cm at 60°C), operando **XRD** reveals severe reductive decomposition against metallic Li below 1.7 V vs. Li/Li+, forming an electronically conductive Ge-alloy layer that accelerates dendrite propagation.`,
      },
      {
        pageNumber: 3,
        sectionTitle: 'Full-Cell Cycling Retention & Interfacial Resistance',
        tableCount: 1,
        markdown: `## 3. Full-Cell Cycling & Interfacial Impedance

Full cells were assembled with NCM811 single-crystal cathodes (mass loading **22.5 mg/cm²**, areal capacity **4.2 mAh/cm²**), cold-pressed electrolyte separators (45 µm thickness), and 20 µm Li-metal anodes under **5 MPa** stack pressure.

### Cycling Stability Summary (1,000 Cycles, 1C, 30°C vs. 60°C)

| Configuration | Temp (°C) | Initial Cap. (mAh/g) | 500th Cycle (%) | 1,000th Cycle (%) | Interfacial R_ct (Ω·cm²) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Li6PS5Cl (Bare) | 30°C | 194.2 | 86.4% | 74.8% | 148.5 |
| Li6PS5Cl + LiF/Li3N SEI | 60°C | 201.6 | 95.7% | 91.2% | 34.2 |
| Al-doped LLZO | 60°C | 189.4 | 92.1% | 85.6% | 92.4 |
| LGPS (Unprotected) | 30°C | 198.0 | 61.3% | Shorted (Cycle 684) | 412.0 |

The **LiF/Li3N** interfacial buffer suppressed interfacial charge-transfer resistance (R_ct) to **34.2 Ω·cm²** after 1,000 cycles at 60°C—more than **4.3× lower** than bare **Li6PS5Cl** at 30°C.`,
      },
      {
        pageNumber: 4,
        sectionTitle: 'Thermal Runaway Calorimetry & Manufacturing Notes',
        tableCount: 1,
        markdown: `## 4. Accelerating Rate Calorimetry (ARC) & Dry-Room Processing

Thermal safety was evaluated using **ARC** on fully charged (4.3 V) pouch cells. Key onset metrics are tabulated below.

### Thermal Runaway Onset Comparison

| Electrolyte System | Self-Heating Onset T1 (°C) | Thermal Runaway T2 (°C) | Peak Temp T3 (°C) | H2S Gas Evolution |
| --- | ---: | ---: | ---: | --- |
| Conventional LP30 Liquid | 98°C | 142°C | 785°C | None (HF present) |
| Li6PS5Cl (Dry-Room -50°C DP) | 164°C | 248°C | 362°C | Trace (< 12 ppm) |
| Al-doped LLZO | 212°C | 318°C | 294°C | None |

From a pilot manufacturing perspective, **Li6PS5Cl** requires a strict dew point of **-50°C** or lower to prevent moisture hydrolysis and **H2S** off-gassing. Roll-to-roll sheet processing with **0.8 wt% PTFE** dry binder yielded flexible free-standing membranes down to 30 µm without degrading room-temperature conductivity below 1.5 mS/cm.`,
      },
    ],
  },
];
