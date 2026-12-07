import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { PublicCaseStateResponse } from '../types/dealbreaker';
import { formatCompanyAge, formatFullFinancingAmount } from './formatters';

function pdfSafeText(input: string | null | undefined): string {
  if (!input) return '';
  return String(input)
    .replace(/\u2212/g, '-') // minus sign
    .replace(/\u2013|\u2014/g, '-') // en/em dash
    .replace(/\u2192/g, '->') // arrow
    .replace(/\u00B1/g, '+/-') // plus-minus
    .replace(/\u00D7/g, 'x') // multiplication sign
    .replace(/\u00B7/g, ' | ') // middle dot
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, '...')
    .replace(/\u2022/g, '-')
    .replace(/\r\n/g, '\n');
}

function formatMetricNumber(value: number | null, applicable: boolean): string {
  if (!applicable) return 'N/A';
  if (value === null) return 'Unavailable';
  const abs = Math.abs(value);
  const formatted = abs.toLocaleString('en-US', {
    minimumFractionDigits: abs % 1 === 0 ? 0 : 1,
    maximumFractionDigits: 2,
  });
  return value < 0 ? `(${formatted})` : formatted;
}

function slugifyFilename(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'credit-case';
}

export function generateCaseReportPdf(caseState: PublicCaseStateResponse): boolean {
  // Never allow downloading hidden facts or reference analysis before an assessment is completed
  if (!caseState.originalAssessment || !caseState.originalSubmission) {
    return false;
  }

  const {
    caseData,
    messages,
    analystNotes,
    submissionHistory,
    originalSubmission,
    originalAssessment,
    revisedSubmission,
    revisedAssessment,
  } = caseState;
  const hasRevision =
    Array.isArray(submissionHistory) &&
    submissionHistory.length >= 2 &&
    Boolean(revisedSubmission && revisedAssessment) &&
    revisedAssessment !== originalAssessment &&
    revisedSubmission?.submissionId !== originalSubmission.submissionId;
  const finalSubmission = hasRevision && revisedSubmission ? revisedSubmission : originalSubmission;
  const finalAssessment = hasRevision && revisedAssessment ? revisedAssessment : originalAssessment;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 16;
  const contentWidth = pageWidth - marginX * 2;
  const bottomLimit = pageHeight - 18;

  // Brand Palette (White, Navy, Blue, Grey)
  const NAVY: [number, number, number] = [16, 42, 67]; // #102A43
  const BLUE: [number, number, number] = [37, 99, 235]; // #2563EB
  const SLATE: [number, number, number] = [100, 116, 139]; // #64748B
  const DARK_TEXT: [number, number, number] = [23, 43, 77]; // #172B4D
  const LIGHT_BG: [number, number, number] = [245, 247, 250]; // #F5F7FA
  const BORDER: [number, number, number] = [226, 232, 240]; // #E2E8F0

  let cursorY = 16;

  const ensureSpace = (neededMm: number) => {
    if (cursorY + neededMm > bottomLimit) {
      doc.addPage();
      cursorY = 18;
    }
  };

  const addSectionHeading = (title: string) => {
    ensureSpace(16);
    cursorY += 3;
    doc.setDrawColor(...BLUE);
    doc.setLineWidth(0.7);
    doc.line(marginX, cursorY, marginX + contentWidth, cursorY);
    cursorY += 5.5;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(...NAVY);
    doc.text(pdfSafeText(title), marginX, cursorY);
    cursorY += 5.5;
  };

  const addSubheading = (title: string) => {
    ensureSpace(10);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(...NAVY);
    doc.text(pdfSafeText(title), marginX, cursorY);
    cursorY += 4.5;
  };

  const addWrappedParagraph = (text: string, fontSize = 9.5, color = DARK_TEXT, indentMm = 0) => {
    const safe = pdfSafeText(text).trim();
    if (!safe) return;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(fontSize);
    doc.setTextColor(...color);
    const lineHeight = fontSize * 0.44;
    const lines = doc.splitTextToSize(safe, contentWidth - indentMm) as string[];
    for (const line of lines) {
      ensureSpace(lineHeight + 2);
      doc.text(line, marginX + indentMm, cursorY);
      cursorY += lineHeight;
    }
    cursorY += 2.2;
  };

  const addBulletList = (items: string[], emptyFallback: string) => {
    const clean = (items ?? []).map((x) => pdfSafeText(x).trim()).filter(Boolean);
    if (clean.length === 0) {
      addWrappedParagraph(emptyFallback, 9, SLATE);
      return;
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    const lineHeight = 4.2;
    for (const item of clean) {
      const lines = doc.splitTextToSize(item, contentWidth - 6) as string[];
      ensureSpace(lines.length * lineHeight + 2);
      doc.setTextColor(...BLUE);
      doc.text('-', marginX + 1.5, cursorY);
      doc.setTextColor(...DARK_TEXT);
      lines.forEach((line, idx) => {
        if (idx > 0) ensureSpace(lineHeight + 1.5);
        doc.text(line, marginX + 5.5, cursorY);
        cursorY += lineHeight;
      });
      cursorY += 1.2;
    }
    cursorY += 1.5;
  };

  const getAutoTableFinalY = (): number => {
    const docWithTable = doc as jsPDF & { lastAutoTable?: { finalY: number } };
    return (docWithTable.lastAutoTable?.finalY ?? cursorY) + 6;
  };

  // --- Cover / Top Banner ---
  const completionDate = new Date().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  const difficultyLabel =
    caseData.difficulty.charAt(0).toUpperCase() + caseData.difficulty.slice(1);

  doc.setFillColor(...NAVY);
  doc.rect(0, 0, pageWidth, 30, 'F');
  doc.setFillColor(...BLUE);
  doc.rect(0, 30, pageWidth, 1.5, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.setTextColor(255, 255, 255);
  doc.text('DEALBREAKER', marginX, 13);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(219, 234, 254);
  doc.text('Commercial Credit Analysis Simulation Report', marginX, 20.5);

  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text(`Completed: ${pdfSafeText(completionDate)}`, pageWidth - marginX, 13, { align: 'right' });
  doc.text(`Difficulty: ${pdfSafeText(difficultyLabel)}`, pageWidth - marginX, 20.5, { align: 'right' });

  cursorY = 40;

  // Company Title + Metadata Strip
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(...NAVY);
  const companyTitleLines = doc.splitTextToSize(pdfSafeText(caseData.companyName), contentWidth) as string[];
  for (const line of companyTitleLines) {
    doc.text(line, marginX, cursorY);
    cursorY += 6.5;
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(...SLATE);
  doc.text(
    pdfSafeText(
      `${caseData.industry}  |  ${formatCompanyAge(caseData.operatingHistory)}  |  ${difficultyLabel} Difficulty`
    ),
    marginX,
    cursorY
  );
  cursorY += 7;

  // Summary Metrics Banner Box
  const finalTotal = finalAssessment.scoring?.totalScore ?? 0;
  const finalMax = finalAssessment.scoring?.maxScore ?? 25;
  const finalPct = finalAssessment.scoring?.percentage ?? Math.round((finalTotal / finalMax) * 100);
  const fullFacilityAmount = formatFullFinancingAmount(
    caseData.financingRequest.amount,
    caseData.financingRequest.currency,
    caseData.financingRequest.unitLabel
  );

  doc.setFillColor(...LIGHT_BG);
  doc.setDrawColor(...BORDER);
  doc.roundedRect(marginX, cursorY, contentWidth, 20, 2, 2, 'FD');

  const colW = contentWidth / 3;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...SLATE);
  doc.text('FINAL PRACTICE SCORE', marginX + 4, cursorY + 6.5);
  doc.text('FINAL RECOMMENDATION', marginX + colW + 4, cursorY + 6.5);
  doc.text('REQUESTED FACILITY', marginX + colW * 2 + 4, cursorY + 6.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...BLUE);
  doc.text(`${finalPct}% (${finalTotal} / ${finalMax} pts)`, marginX + 4, cursorY + 14);
  doc.setTextColor(...NAVY);
  const recShort = doc.splitTextToSize(pdfSafeText(finalSubmission.decision), colW - 8) as string[];
  doc.setFontSize(9.5);
  doc.text(recShort[0] ?? '', marginX + colW + 4, cursorY + 14);
  doc.text(pdfSafeText(fullFacilityAmount), marginX + colW * 2 + 4, cursorY + 14);

  cursorY += 26;

  // --- Section 1: Company Background & Financing Request ---
  addSectionHeading('1. Borrower Profile & Financing Request');
  addSubheading('Business Background');
  addWrappedParagraph(caseData.businessBackground);

  addSubheading(
    `Financing Request (${fullFacilityAmount} - ${caseData.financingRequest.purpose})`
  );
  addWrappedParagraph(caseData.financingRequest.summary);

  if (caseData.initialCaseNotes.length > 0) {
    addSubheading('Initial Case Context');
    addBulletList(caseData.initialCaseNotes, 'None.');
  }

  // --- Section 2: Financial Information & Verified Credit Metrics ---
  addSectionHeading(
    `2. Historical Financial Information (${caseData.financials.currency}, ${caseData.financials.unitLabel})`
  );
  addWrappedParagraph(
    `${caseData.financials.basisLabel}. All statement figures below are expressed in ${caseData.financials.unitLabel} unless otherwise noted.`,
    8.5,
    SLATE
  );

  autoTable(doc, {
    startY: cursorY,
    margin: { left: marginX, right: marginX },
    head: [
      [
        'Financial Metric',
        pdfSafeText(caseData.financials.periodPriorLabel),
        pdfSafeText(caseData.financials.periodCurrentLabel),
        'Period Change',
      ],
    ],
    body: caseData.financials.rows.map((row) => [
      pdfSafeText(row.note ? `${row.label}\n(${row.note})` : row.label),
      pdfSafeText(formatMetricNumber(row.prior, row.applicable)),
      pdfSafeText(formatMetricNumber(row.current, row.applicable)),
      pdfSafeText(row.changeDisplay),
    ]),
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      textColor: DARK_TEXT,
      cellPadding: 2.8,
      lineColor: BORDER,
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: NAVY,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8.5,
    },
    alternateRowStyles: {
      fillColor: LIGHT_BG,
    },
    columnStyles: {
      0: { cellWidth: 78 },
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right' },
    },
    rowPageBreak: 'avoid',
  });
  cursorY = getAutoTableFinalY();

  addSubheading('Verified Credit Metrics & Ratios');
  autoTable(doc, {
    startY: cursorY,
    margin: { left: marginX, right: marginX },
    head: [
      [
        'Credit Metric / Ratio',
        'Formula',
        pdfSafeText(caseData.financials.periodPriorLabel),
        pdfSafeText(caseData.financials.periodCurrentLabel),
      ],
    ],
    body: caseData.financials.ratios.map((rt) => [
      pdfSafeText(rt.caveat ? `${rt.label}\n(${rt.caveat})` : rt.label),
      pdfSafeText(rt.formula),
      pdfSafeText(rt.priorValue),
      pdfSafeText(rt.currentValue),
    ]),
    styles: {
      font: 'helvetica',
      fontSize: 8,
      textColor: DARK_TEXT,
      cellPadding: 2.5,
      lineColor: BORDER,
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [30, 58, 95],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
    },
    alternateRowStyles: {
      fillColor: LIGHT_BG,
    },
    columnStyles: {
      0: { cellWidth: 56 },
      1: { cellWidth: 62 },
      2: { halign: 'right' },
      3: { halign: 'right' },
    },
    rowPageBreak: 'avoid',
  });
  cursorY = getAutoTableFinalY();

  if (caseData.financials.analyticalLimitations.length > 0) {
    addSubheading('Scope & Calculation Limitations');
    addBulletList(caseData.financials.analyticalLimitations, 'None.');
  }

  // --- Section 3: Management Interview Transcript ---
  addSectionHeading('3. Management Due Diligence Interview');
  if (!messages || messages.length === 0) {
    addWrappedParagraph(
      'No management due diligence questions were asked during this simulation.',
      9.5,
      SLATE
    );
  } else {
    for (const msg of messages) {
      const speaker =
        msg.role === 'user'
          ? 'Credit Analyst (You)'
          : msg.responseType === 'concept_explanation'
          ? 'Credit Concept Reference'
          : msg.role === 'system'
          ? 'Simulation Guidance'
          : `${caseData.companyName} Management`;
      addSubheading(speaker);
      addWrappedParagraph(msg.content, 9, DARK_TEXT, 2);
    }
  }

  // --- Section 4: Analyst Notes ---
  addSectionHeading("4. Analyst's Working Notes");
  const noteItems = [
    { label: 'Initial Financial Observations', val: analystNotes.observations },
    { label: 'Credit Strengths', val: analystNotes.strengths },
    { label: 'Material Risks & Concerns', val: analystNotes.risks },
    { label: 'Due Diligence Findings & Open Gaps', val: analystNotes.dueDiligence },
  ];
  for (const item of noteItems) {
    addSubheading(item.label);
    addWrappedParagraph(item.val.trim() || 'No notes recorded.', 9, item.val.trim() ? DARK_TEXT : SLATE, 2);
  }

  // --- Section 5: Original Lending Recommendation ---
  addSectionHeading('5. Original Lending Recommendation');
  addSubheading(`Decision: ${originalSubmission.decision}`);
  addSubheading('Supporting Credit Reasoning & Evidence');
  addWrappedParagraph(originalSubmission.supportingReasoning);
  addSubheading('Proposed Safeguards, Conditions & Next Steps');
  addWrappedParagraph(originalSubmission.safeguardsAndNextSteps);

  // --- Section 6: Revised Recommendation & Score Comparison (if applicable) ---
  if (hasRevision && revisedSubmission && revisedAssessment) {
    addSectionHeading('6. Revised Lending Recommendation & Score Comparison');
    addSubheading(`Revised Decision: ${revisedSubmission.decision}`);
    addSubheading('Revised Supporting Reasoning & Evidence');
    addWrappedParagraph(revisedSubmission.supportingReasoning);
    addSubheading('Revised Safeguards, Conditions & Next Steps');
    addWrappedParagraph(revisedSubmission.safeguardsAndNextSteps);

    if (revisedAssessment.revisionComparison) {
      const comp = revisedAssessment.revisionComparison;
      addSubheading('Original vs. Revised Score Progression');
      addWrappedParagraph(
        `Original Score: ${comp.originalPercentage}% (${comp.originalTotalScore}/25) -> Revised Score: ${comp.revisedPercentage}% (${comp.revisedTotalScore}/25) | Change: ${comp.percentageDelta >= 0 ? '+' : ''}${comp.percentageDelta} percentage points (${comp.scoreDelta >= 0 ? '+' : ''}${comp.scoreDelta} pts)`
      );
      addWrappedParagraph(comp.summary);

      if (comp.dimensionDeltas && comp.dimensionDeltas.length > 0) {
        autoTable(doc, {
          startY: cursorY,
          margin: { left: marginX, right: marginX },
          head: [['Assessment Dimension', 'Original', 'Revised', 'Change']],
          body: comp.dimensionDeltas.map((d) => [
            pdfSafeText(d.dimension),
            `${d.originalScore} / 5`,
            `${d.revisedScore} / 5`,
            `${d.delta > 0 ? '+' : ''}${d.delta}`,
          ]),
          styles: {
            font: 'helvetica',
            fontSize: 8.5,
            textColor: DARK_TEXT,
            cellPadding: 2.5,
            lineColor: BORDER,
            lineWidth: 0.2,
          },
          headStyles: {
            fillColor: NAVY,
            textColor: [255, 255, 255],
            fontStyle: 'bold',
          },
          alternateRowStyles: { fillColor: LIGHT_BG },
          columnStyles: {
            1: { halign: 'right' },
            2: { halign: 'right' },
            3: { halign: 'right' },
          },
          rowPageBreak: 'avoid',
        });
        cursorY = getAutoTableFinalY();
      }

      addSubheading('Improvements Made');
      addBulletList(comp.improvementsMade, 'None specified.');
      addSubheading('Remaining Weaknesses');
      addBulletList(comp.remainingWeaknesses, 'None specified.');
    }
  }

  // --- Section 7 (or 6): Overall & Five-Dimension Assessment ---
  const assessmentSecNum = hasRevision ? 7 : 6;
  addSectionHeading(`${assessmentSecNum}. Commercial Credit Assessment (${hasRevision ? 'Final / Revised' : 'Overall'})`);
  addSubheading(`Educational Practice Score: ${finalPct}% (${finalTotal} / ${finalMax} pts) - ${difficultyLabel} Difficulty`);
  addWrappedParagraph(finalAssessment.overallAssessment);
  addSubheading('Submission Summary');
  addWrappedParagraph(finalAssessment.submissionSummary, 9, SLATE);

  autoTable(doc, {
    startY: cursorY,
    margin: { left: marginX, right: marginX },
    head: [['Dimension', 'Score', 'Status', 'Evaluation & Key Takeaway']],
    body: finalAssessment.dimensions.map((dim) => [
      pdfSafeText(dim.dimension),
      `${dim.score} / 5`,
      pdfSafeText(dim.status),
      pdfSafeText(`${dim.evaluation}\nKey takeaway: ${dim.keyTakeaway}`),
    ]),
    styles: {
      font: 'helvetica',
      fontSize: 8.2,
      textColor: DARK_TEXT,
      cellPadding: 2.8,
      lineColor: BORDER,
      lineWidth: 0.2,
      valign: 'top',
    },
    headStyles: {
      fillColor: NAVY,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8.5,
    },
    alternateRowStyles: { fillColor: LIGHT_BG },
    columnStyles: {
      0: { cellWidth: 34, fontStyle: 'bold' },
      1: { cellWidth: 16, halign: 'center' },
      2: { cellWidth: 26 },
      3: { cellWidth: contentWidth - 76 },
    },
    rowPageBreak: 'avoid',
  });
  cursorY = getAutoTableFinalY();

  // Strengths, Overlooked Risks & Suggestions
  addSubheading('Strengths of Submission');
  addBulletList(finalAssessment.strengths, 'None highlighted.');

  addSubheading('Overlooked Risks & Information Gaps');
  addBulletList(finalAssessment.overlookedRisksAndGaps, 'No additional material risks identified.');

  addSubheading('Specific Suggestions for Improvement');
  addBulletList(finalAssessment.suggestionsForImprovement, 'None specified.');

  // --- Section 8 (or 7): Reference Credit Analysis ---
  const refSecNum = assessmentSecNum + 1;
  addSectionHeading(`${refSecNum}. Reference Credit Analysis`);
  addSubheading(
    `Reference Decision: ${finalAssessment.referenceAnalysis.recommendedDecision}  |  Underlying Credit Profile: ${finalAssessment.referenceAnalysis.creditProfileReveal}`
  );
  if (finalAssessment.referenceAnalysis.defensibleAlternatives.length > 0) {
    addWrappedParagraph(
      `Defensible Alternatives: ${finalAssessment.referenceAnalysis.defensibleAlternatives.join(' | ')}`,
      9,
      SLATE
    );
  }
  addWrappedParagraph(finalAssessment.referenceAnalysis.analysisNarrative);
  addSubheading('Core Credit Drivers');
  addBulletList(finalAssessment.referenceAnalysis.keyDrivers, 'None.');
  addSubheading('Recommended Safeguards / Next Steps');
  addBulletList(finalAssessment.referenceAnalysis.recommendedConditionsOrNextSteps, 'None.');

  // --- Educational Disclaimer ---
  ensureSpace(24);
  cursorY += 3;
  const disclaimerText = pdfSafeText(
    `Educational Practice Disclaimer: All financial profiles, company details, scores, and analyst feedback in this report were generated for educational commercial credit practice calibrated to ${difficultyLabel} difficulty on a fictional borrower. Scores and reference commentary are not validated credit ratings, official academic grades, or professional lending advice.`
  );
  const discLines = doc.splitTextToSize(disclaimerText, contentWidth - 8) as string[];
  const boxH = discLines.length * 4 + 9;
  ensureSpace(boxH + 4);
  doc.setFillColor(...LIGHT_BG);
  doc.setDrawColor(...BORDER);
  doc.roundedRect(marginX, cursorY, contentWidth, boxH, 2, 2, 'FD');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(...SLATE);
  let dy = cursorY + 5.5;
  for (const line of discLines) {
    doc.text(line, marginX + 4, dy);
    dy += 4;
  }

  // Page numbers & running footer on every page
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.2);
    doc.line(marginX, pageHeight - 13, pageWidth - marginX, pageHeight - 13);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...SLATE);
    doc.text(
      pdfSafeText(`Dealbreaker Case Report - ${caseData.companyName}`),
      marginX,
      pageHeight - 8.5
    );
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - marginX, pageHeight - 8.5, {
      align: 'right',
    });
  }

  const filename = `Dealbreaker-Case-Report-${slugifyFilename(caseData.companyName)}.pdf`;
  doc.save(filename);
  return true;
}
