import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Download, Send, Home, ArrowLeft, LoaderCircle } from 'lucide-react';
import { useLayoutStore } from '../stores/useLayoutStore';
import { apiService } from '../services/api';
import { Project } from '../types';
import { formatINR, registerUnicodePdfFont } from '../utils/pdfFonts';
import jsPDF from 'jspdf';
import toast from 'react-hot-toast';

export const QuotationPreviewPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { items, roomName, projectId: storeProjectId, lengthFt, widthFt, heightFt, pricingSettings } = useLayoutStore();
  const quotationRef = useRef<HTMLDivElement>(null);

  const activeProjectId = id || storeProjectId || 'proj-1';
  const [project, setProject] = useState<Project | null>(null);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    let active = true;
    apiService
      .getProjectById(activeProjectId)
      .then((proj) => {
        if (active && proj) setProject(proj);
      })
      .catch(() => {
        // Fallback handled via default client details
      });
    return () => {
      active = false;
    };
  }, [activeProjectId]);

  const costBreakdown = useMemo(() => apiService.calculateCost(items, pricingSettings), [items, pricingSettings]);

  const quoteDate = useMemo(
    () =>
      new Date().toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }),
    []
  );

  const validUntilDate = useMemo(
    () =>
      new Date(Date.now() + 30 * 86400000).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }),
    []
  );

  const quoteNumber = useMemo(() => {
    const year = new Date().getFullYear();
    const suffix = activeProjectId.replace(/[^a-zA-Z0-9]/g, '').slice(-4).toUpperCase().padStart(4, '0');
    return `SS-${year}-${suffix}`;
  }, [activeProjectId]);

  const clientName = project?.client?.name || 'Rohan Mehta';
  const clientLocation =
    [project?.client?.address, project?.client?.city].filter(Boolean).join(', ') || 'Mumbai, Maharashtra';
  const clientContact = project?.client?.phone || '9876543210';
  const displayProjectName = project?.name || roomName || 'Modern Bedroom';

  const commercialAdjustment = useMemo(() => {
    const adjusted = Math.round(
      costBreakdown.itemsTotal *
        (1 + (pricingSettings.profitMargin ?? 20) / 100) *
        (1 - (pricingSettings.discount ?? 0) / 100)
    );
    return adjusted - costBreakdown.itemsTotal;
  }, [costBreakdown.itemsTotal, pricingSettings.profitMargin, pricingSettings.discount]);

  const handleDownloadPDF = async () => {
    setDownloading(true);
    try {
      const doc = new jsPDF({
        unit: 'pt',
        format: 'a4',
      });

      const fontName = await registerUnicodePdfFont(doc);

      const pageWidth = 595;
      const leftMargin = 40;
      const rightEdge = 555;
      let y = 0;

      // Header Banner
      doc.setFillColor(15, 22, 41);
      doc.rect(0, 0, pageWidth, 88, 'F');

      doc.setTextColor(255, 255, 255);
      doc.setFont(fontName, 'bold');
      doc.setFontSize(17);
      doc.text('SMARTSPACE ERP', leftMargin, 40);
      doc.setFont(fontName, 'normal');
      doc.setFontSize(9);
      doc.setTextColor(203, 213, 225);
      doc.text('PARAMETRIC INTERIOR DESIGN & ESTIMATION STUDIO', leftMargin, 57);

      doc.setTextColor(255, 255, 255);
      doc.setFont(fontName, 'bold');
      doc.setFontSize(16);
      doc.text('QUOTATION', rightEdge, 38, { align: 'right' });
      doc.setFont(fontName, 'normal');
      doc.setFontSize(9);
      doc.text(`Ref: ${quoteNumber}`, rightEdge, 54, { align: 'right' });
      doc.text(`Issue Date: ${quoteDate}`, rightEdge, 68, { align: 'right' });

      // Bill To & Project Details
      y = 118;
      doc.setTextColor(100, 116, 139);
      doc.setFont(fontName, 'bold');
      doc.setFontSize(8.5);
      doc.text('BILL TO', leftMargin, y);
      doc.text('PROJECT DETAILS', 340, y);

      y += 16;
      doc.setTextColor(15, 23, 42);
      doc.setFontSize(10.5);
      doc.text(clientName, leftMargin, y);
      doc.text(displayProjectName, 340, y);

      y += 15;
      doc.setFont(fontName, 'normal');
      doc.setFontSize(9);
      doc.setTextColor(71, 85, 105);
      const locationLines = doc.splitTextToSize(clientLocation, 240);
      doc.text(locationLines, leftMargin, y);
      doc.text(`Room: ${roomName || 'Master Bedroom'} (${lengthFt} × ${widthFt} × ${heightFt} ft)`, 340, y);

      const nextLeftY = y + locationLines.length * 12;
      doc.text(`Contact: ${clientContact}`, leftMargin, nextLeftY);
      doc.text(`Valid Until: ${validUntilDate}`, 340, y + 14);

      y = Math.max(nextLeftY, y + 28) + 22;

      // Table Header
      const drawTableHeader = (topY: number) => {
        doc.setFillColor(241, 245, 249);
        doc.rect(leftMargin, topY, rightEdge - leftMargin, 24, 'F');
        doc.setFont(fontName, 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(71, 85, 105);
        doc.text('Sr.', leftMargin + 8, topY + 16);
        doc.text('Item & Specification', leftMargin + 36, topY + 16);
        doc.text('Qty', 355, topY + 16, { align: 'center' });
        doc.text('Rate (INR)', 445, topY + 16, { align: 'right' });
        doc.text('Amount (INR)', rightEdge - 8, topY + 16, { align: 'right' });
      };

      drawTableHeader(y);
      y += 38;

      const ensureSpace = (needed: number) => {
        if (y + needed > 775) {
          doc.addPage();
          y = 48;
          drawTableHeader(y);
          y += 38;
        }
      };

      // Itemized Rows
      doc.setFont(fontName, 'normal');
      doc.setFontSize(9);
      if (costBreakdown.items.length === 0) {
        doc.setTextColor(100, 116, 139);
        doc.text('No furniture items placed in the active layout.', leftMargin + 36, y);
        y += 24;
      } else {
        costBreakdown.items.forEach((item, index) => {
          const descLines = doc.splitTextToSize(item.description, 275);
          const rowHeight = Math.max(22, descLines.length * 13 + 8);
          ensureSpace(rowHeight);

          doc.setFont(fontName, 'normal');
          doc.setTextColor(100, 116, 139);
          doc.text(`${index + 1}`, leftMargin + 8, y);

          doc.setTextColor(15, 23, 42);
          doc.text(descLines, leftMargin + 36, y);

          doc.text(`${item.quantity}`, 355, y, { align: 'center' });
          doc.text(formatINR(item.rate), 445, y, { align: 'right' });
          doc.setFont(fontName, 'bold');
          doc.text(formatINR(item.amount), rightEdge - 8, y, { align: 'right' });

          y += rowHeight - 4;
          doc.setDrawColor(241, 245, 249);
          doc.line(leftMargin, y, rightEdge, y);
          y += 14;
        });
      }

      // Cost Summary Block
      ensureSpace(195);
      y += 6;
      doc.setDrawColor(203, 213, 225);
      doc.line(leftMargin, y, rightEdge, y);
      y += 20;

      const summaryXLabel = 345;
      const drawSummaryRow = (label: string, val: string, bold = false, accent = false) => {
        doc.setFont(fontName, bold ? 'bold' : 'normal');
        doc.setFontSize(bold ? 10 : 9);
        doc.setTextColor(accent ? 91 : 71, accent ? 79 : 85, accent ? 224 : 105);
        doc.text(label, summaryXLabel, y);
        doc.setTextColor(accent ? 91 : 15, accent ? 79 : 23, accent ? 224 : 42);
        doc.text(val, rightEdge - 8, y, { align: 'right' });
        y += bold ? 20 : 16;
      };

      drawSummaryRow('Items Total (incl. finishes)', formatINR(costBreakdown.itemsTotal));
      if (commercialAdjustment !== 0) {
        const sign = commercialAdjustment >= 0 ? '+' : '-';
        drawSummaryRow(
          `Margin / Discount (${pricingSettings.profitMargin}% / -${pricingSettings.discount}%)`,
          `${sign}${formatINR(Math.abs(commercialAdjustment))}`
        );
      }
      drawSummaryRow('Labor & Installation', formatINR(costBreakdown.laborCharges));
      drawSummaryRow('Transport & Handling', formatINR(costBreakdown.transport));
      drawSummaryRow(`Contingency (${pricingSettings.contingency}%)`, formatINR(costBreakdown.otherCharges));

      doc.setDrawColor(226, 232, 240);
      doc.line(summaryXLabel, y - 6, rightEdge, y - 6);
      y += 6;
      drawSummaryRow('Sub Total', formatINR(costBreakdown.subTotal), true);
      drawSummaryRow(
        pricingSettings.applyGst ? `GST (${costBreakdown.gstPercent}%)` : 'GST (Not Applied)',
        formatINR(costBreakdown.gstAmount)
      );

      doc.setFillColor(244, 243, 255);
      doc.rect(summaryXLabel - 10, y - 12, rightEdge - summaryXLabel + 10, 28, 'F');
      doc.setFont(fontName, 'bold');
      doc.setFontSize(11.5);
      doc.setTextColor(91, 79, 224);
      doc.text('Total Amount', summaryXLabel, y + 6);
      doc.text(formatINR(costBreakdown.totalAmount), rightEdge - 8, y + 6, { align: 'right' });
      y += 40;

      // Terms & Conditions
      ensureSpace(75);
      doc.setTextColor(51, 65, 85);
      doc.setFont(fontName, 'bold');
      doc.setFontSize(9);
      doc.text('Terms & Conditions', leftMargin, y);
      doc.setFont(fontName, 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(100, 116, 139);
      y += 15;
      doc.text(`1. This quotation is valid for 30 days (until ${validUntilDate}).`, leftMargin, y);
      y += 14;
      doc.text('2. 50% advance payment required to confirm and initiate procurement.', leftMargin, y);
      y += 14;
      doc.text('3. Balance payable upon delivery and site installation completion.', leftMargin, y);

      doc.save(`Quotation_${quoteNumber}.pdf`);
      toast.success('Quotation PDF generated & downloaded!');
    } catch (err) {
      console.error(err);
      toast.error('Could not generate PDF');
    } finally {
      setDownloading(false);
    }
  };

  const handleSendClient = () => {
    toast.success(`Quotation ${quoteNumber} prepared for ${clientName} (${clientContact})!`);
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Action Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Quotation Preview</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Formal client quotation generated from design specifications and pricing settings.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={() => navigate(`/projects/${activeProjectId}/pricing`)}
            className="btn-outline flex items-center gap-1.5 text-xs py-2"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Pricing</span>
          </button>

          <button
            onClick={handleSendClient}
            className="btn-outline flex items-center gap-1.5 text-xs py-2 text-primary border-primary/30 hover:bg-primary/5 font-semibold"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Send to Client</span>
          </button>

          <button
            onClick={handleDownloadPDF}
            disabled={downloading}
            className="btn-primary flex items-center gap-1.5 text-xs py-2 shadow-md shadow-primary/25 disabled:opacity-60"
          >
            {downloading ? <LoaderCircle className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            <span>{downloading ? 'Generating PDF…' : 'Download PDF'}</span>
          </button>
        </div>
      </div>

      {/* Formal Document Card */}
      <div ref={quotationRef} className="card !p-8 md:!p-10 space-y-8 bg-white border border-slate-200/90 shadow-xl">
        {/* Document Header */}
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-6 pb-6 border-b border-slate-200">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-primary flex items-center justify-center text-white shadow-md shadow-primary/20">
              <Home className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-black tracking-wider text-slate-900 uppercase">
                SMARTSPACE ERP
              </div>
              <div className="text-[11px] text-slate-500 font-medium">
                Parametric Design Studio &amp; Estimation Engine
              </div>
            </div>
          </div>

          <div className="text-right">
            <h2 className="text-xl font-black tracking-wider text-slate-900 uppercase">
              QUOTATION
            </h2>
            <p className="text-xs font-bold text-primary mt-0.5">{quoteNumber}</p>
            <p className="text-xs text-slate-500 mt-0.5">Issue Date: {quoteDate}</p>
            <p className="text-[11px] text-slate-400">Valid Until: {validUntilDate}</p>
          </div>
        </div>

        {/* Bill To & Project Info */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs">
          <div>
            <span className="font-bold text-slate-400 uppercase tracking-wider block mb-1">
              Bill To
            </span>
            <p className="font-bold text-sm text-slate-900">{clientName}</p>
            <p className="text-slate-600 mt-0.5">{clientLocation}</p>
            <p className="text-slate-500 mt-0.5">Ph: {clientContact}</p>
          </div>

          <div className="sm:text-right">
            <span className="font-bold text-slate-400 uppercase tracking-wider block mb-1">
              Project
            </span>
            <p className="font-bold text-sm text-slate-900">{displayProjectName}</p>
            <p className="text-slate-600 mt-0.5">
              {roomName || 'Master Bedroom'} · {lengthFt} × {widthFt} × {heightFt} ft
            </p>
            <p className="text-slate-400 mt-0.5">Project ID: {activeProjectId}</p>
          </div>
        </div>

        {/* Itemized Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-y border-slate-200 bg-slate-50/70">
                <th className="py-2.5 px-3 text-xs font-bold text-slate-600 uppercase tracking-wider">Sr. No.</th>
                <th className="py-2.5 px-3 text-xs font-bold text-slate-600 uppercase tracking-wider">Item</th>
                <th className="py-2.5 px-3 text-xs font-bold text-slate-600 uppercase tracking-wider">Specification</th>
                <th className="py-2.5 px-3 text-xs font-bold text-slate-600 uppercase tracking-wider text-center">Qty</th>
                <th className="py-2.5 px-3 text-xs font-bold text-slate-600 uppercase tracking-wider text-right">Rate (₹)</th>
                <th className="py-2.5 px-3 text-xs font-bold text-slate-600 uppercase tracking-wider text-right">Amount (₹)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {costBreakdown.items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 px-3 text-center text-slate-400">
                    No furniture items placed in the active layout.
                  </td>
                </tr>
              ) : (
                costBreakdown.items.map((item, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/50">
                    <td className="py-3 px-3 text-slate-400 font-semibold">{idx + 1}</td>
                    <td className="py-3 px-3 font-bold text-slate-900">{item.name}</td>
                    <td className="py-3 px-3 text-slate-600">{item.description}</td>
                    <td className="py-3 px-3 text-slate-800 text-center font-semibold">{item.quantity}</td>
                    <td className="py-3 px-3 text-slate-700 text-right font-medium">
                      {formatINR(item.rate)}
                    </td>
                    <td className="py-3 px-3 text-slate-900 text-right font-bold">
                      {formatINR(item.amount)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Totals Block */}
        <div className="flex flex-col sm:flex-row justify-between items-start pt-4 border-t border-slate-200 gap-6">
          <div className="max-w-md text-xs text-slate-500 space-y-1.5">
            <p className="font-bold text-slate-800 uppercase tracking-wider">Terms &amp; Conditions</p>
            <p>1. This quotation is valid for 30 days from date of issue ({validUntilDate}).</p>
            <p>2. 50% advance payment required to initiate manufacturing.</p>
            <p>3. Balance payable upon delivery and installation completion.</p>
          </div>

          <div className="w-full sm:w-72 space-y-2 text-xs">
            <div className="flex justify-between py-0.5 text-slate-600">
              <span>Items Total (incl. finishes)</span>
              <span className="font-semibold text-slate-900">{formatINR(costBreakdown.itemsTotal)}</span>
            </div>
            {commercialAdjustment !== 0 && (
              <div className="flex justify-between py-0.5 text-slate-600">
                <span>
                  Margin / Discount ({pricingSettings.profitMargin}% / -{pricingSettings.discount}%)
                </span>
                <span className="font-semibold text-slate-900">
                  {commercialAdjustment >= 0 ? '+' : '-'}
                  {formatINR(Math.abs(commercialAdjustment))}
                </span>
              </div>
            )}
            <div className="flex justify-between py-0.5 text-slate-600">
              <span>Labor &amp; Installation</span>
              <span className="font-semibold text-slate-900">{formatINR(costBreakdown.laborCharges)}</span>
            </div>
            <div className="flex justify-between py-0.5 text-slate-600">
              <span>Transport &amp; Handling</span>
              <span className="font-semibold text-slate-900">{formatINR(costBreakdown.transport)}</span>
            </div>
            <div className="flex justify-between py-0.5 text-slate-600">
              <span>Contingency ({pricingSettings.contingency}%)</span>
              <span className="font-semibold text-slate-900">{formatINR(costBreakdown.otherCharges)}</span>
            </div>
            <div className="flex justify-between py-1.5 border-t border-slate-200 text-slate-700 font-semibold">
              <span>Sub Total</span>
              <span className="text-slate-900">{formatINR(costBreakdown.subTotal)}</span>
            </div>
            <div className="flex justify-between py-0.5 text-slate-600">
              <span>
                {pricingSettings.applyGst ? `GST (${costBreakdown.gstPercent}%)` : 'GST (Not Applied)'}
              </span>
              <span className="font-semibold text-slate-900">{formatINR(costBreakdown.gstAmount)}</span>
            </div>
            <div className="flex justify-between py-2.5 px-3 rounded-xl bg-primary/10 border border-primary/20 text-sm font-black text-primary">
              <span>Total</span>
              <span className="text-base">{formatINR(costBreakdown.totalAmount)}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
