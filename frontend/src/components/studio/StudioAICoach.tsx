import React, { useEffect, useState } from 'react';
import { LoaderCircle, Sparkles, Wand2, LayoutGrid, MessageCircle } from 'lucide-react';
import { FurnitureCatalogItem, LayoutItem } from '../../types';
import { DesignAnalysis } from '../../utils/layout3d';
import { aiService, placeSuggestionsInRoom } from '../../services/aiService';
import toast from 'react-hot-toast';

interface CoachMessage {
  id: string;
  role: 'ai' | 'you';
  text: string;
}

interface Props {
  roomType: string;
  lengthFt: number;
  widthFt: number;
  heightFt: number;
  items: LayoutItem[];
  catalog: FurnitureCatalogItem[];
  analysis: DesignAnalysis;
  onReplaceItems: (items: LayoutItem[], animate?: boolean) => void;
  onSetPositions: (items: LayoutItem[], animate?: boolean) => void;
  onApplySuggestion: () => void;
  predictedCost: number | null;
  costRange: { min: number; max: number } | null;
  costSource: 'ai' | 'local' | null;
}

export const StudioAICoach: React.FC<Props> = ({
  roomType,
  lengthFt,
  widthFt,
  heightFt,
  items,
  catalog,
  analysis,
  onReplaceItems,
  onSetPositions,
  onApplySuggestion,
  predictedCost,
  costRange,
  costSource,
}) => {
  const [busy, setBusy] = useState<'furnish' | 'optimize' | null>(null);
  const [style, setStyle] = useState('MODERN');
  const [budget, setBudget] = useState('MEDIUM');
  const [lastMethod, setLastMethod] = useState<string>('rules / heuristic');
  const [messages, setMessages] = useState<CoachMessage[]>([
    {
      id: 'welcome',
      role: 'ai',
      text: 'AI Design Coach ready: Auto-furnish rooms, greedy layout optimization, and parametric cost estimation.',
    },
  ]);

  useEffect(() => {
    if (!analysis.recommendation) return;
    const tip =
      analysis.collisionPairs.length || analysis.doorObstructions.length || analysis.boundaryItemIds.length
        ? analysis.recommendation
        : `Score ${analysis.score}/100 — ${analysis.recommendation}`;
    setMessages((prev) => {
      const last = prev[prev.length - 1];
      if (last?.text === tip) return prev;
      return [...prev.slice(-5), { id: `tip-${Date.now()}`, role: 'ai', text: tip }];
    });
  }, [analysis.recommendation, analysis.score, analysis.collisionPairs.length, analysis.doorObstructions.length, analysis.boundaryItemIds.length]);

  const push = (role: 'ai' | 'you', text: string) =>
    setMessages((prev) => [...prev.slice(-8), { id: `${role}-${Date.now()}`, role, text }]);

  const handleFurnish = async () => {
    setBusy('furnish');
    push('you', `Furnish as ${style.toLowerCase()} · ${budget.toLowerCase()} budget`);
    try {
      const result = await aiService.recommend({
        room_type: roomType || 'BEDROOM',
        style_preference: style,
        budget_tier: budget,
        room_area_sqft: lengthFt * widthFt,
        room_length_ft: lengthFt,
        room_width_ft: widthFt,
      });
      const drafts = placeSuggestionsInRoom(result.suggested_items, catalog, lengthFt, widthFt);
      const withIds: LayoutItem[] = drafts.map((d, i) => ({
        ...d,
        id: `ai-${Date.now()}-${i}`,
      }));

      // Staggered replace for motion feel
      onReplaceItems([], false);
      await new Promise((r) => setTimeout(r, 80));
      onReplaceItems(withIds, true);
      setTimeout(() => onReplaceItems(withIds, false), 700);

      const method = result.source === 'ai' ? 'Rules Engine · API' : 'Rules Engine · Local';
      setLastMethod(method);
      push(
        'ai',
        [
          `Placed ${withIds.length} items [${method}].`,
          result.fit ? `${result.fit.required_placed}/${result.fit.required_total} essentials fit; footprint ${result.fit.footprint_percent}% of floor.` : '',
          ...(result.warnings || []),
          ...(result.skipped || []).slice(0, 2).map((s) => `Skipped ${s.role}: ${s.reason}.`),
          'Drag items to adjust.',
        ].filter(Boolean).join(' ')
      );
      toast.success('Room furnished with recommended layout');
    } catch {
      toast.error('Could not furnish room');
      push('ai', 'Furnish failed — try again or place pieces manually.');
    } finally {
      setBusy(null);
    }
  };

  const handleOptimize = async () => {
    if (!items.length) {
      toast.error('Add furniture to canvas first');
      return;
    }
    setBusy('optimize');
    push('you', 'Optimize layout clearances');
    try {
      const result = await aiService.optimize({
        room_length_ft: lengthFt,
        room_width_ft: widthFt,
        items,
      });
      onSetPositions(result.optimized_layout, true);
      setTimeout(() => onSetPositions(result.optimized_layout, false), 650);
      const n = result.issues_found.length;
      const method = result.source === 'ai' ? 'AABB Optimizer · API' : 'AABB Optimizer · Local';
      setLastMethod(method);
      push(
        'ai',
        n
          ? `Resolved ${n} clearance issue${n > 1 ? 's' : ''} [${method}]. Items adjusted for optimal circulation.`
          : `Layout already clean with no conflicts [${method}].`
      );
      toast.success(n ? 'Layout clearances optimized' : 'No conflicts detected');
    } catch {
      toast.error('Optimization failed');
    } finally {
      setBusy(null);
    }
  };

  const hasFix =
    analysis.collisionPairs.length > 0 ||
    analysis.doorObstructions.length > 0 ||
    analysis.boundaryItemIds.length > 0;

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-1.5">
          <MessageCircle className="w-4 h-4 text-primary" />
          <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">AI Studio Coach</h3>
        </div>
        <span className="text-[9px] font-bold uppercase tracking-wider text-primary bg-indigo-50 border border-primary/20 px-2 py-0.5 rounded-full">
          {lastMethod}
        </span>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto space-y-2 mb-3 pr-1">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`text-xs leading-relaxed px-3 py-2 rounded-xl transition-all ${
              m.role === 'ai'
                ? 'bg-indigo-50/70 text-slate-800 border border-indigo-100 shadow-sm'
                : 'bg-slate-100 text-slate-600 border border-slate-200 ml-4'
            }`}
          >
            {m.role === 'ai' && (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-primary mb-1">
                <Sparkles className="w-3 h-3" /> Coach Insight
              </span>
            )}
            <p>{m.text}</p>
          </div>
        ))}
      </div>

      {(predictedCost != null || costRange) && (
        <div className="mb-3 p-3 rounded-xl border border-primary/20 bg-indigo-50/50 text-xs shadow-sm">
          <p className="text-[10px] font-bold uppercase tracking-wider text-primary mb-0.5">
            Parametric Cost Estimate ({costSource === 'ai' ? 'ML Regressor' : 'Parametric Formula'})
          </p>
          <p className="text-lg font-black text-slate-900">
            ₹{(predictedCost || 0).toLocaleString('en-IN')}
          </p>
          {costRange && (
            <p className="text-[11px] text-slate-500 mt-0.5">
              Predicted Range: ₹{costRange.min.toLocaleString('en-IN')} – ₹{costRange.max.toLocaleString('en-IN')}
            </p>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2 mb-2.5">
        <div>
          <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Style</label>
          <select
            value={style}
            onChange={(e) => setStyle(e.target.value)}
            className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 focus:ring-2 focus:ring-primary/20 focus:border-primary"
          >
            <option value="MODERN">Modern</option>
            <option value="MINIMALIST">Minimalist</option>
            <option value="CLASSIC">Classic</option>
            <option value="BOHO">Boho</option>
          </select>
        </div>
        <div>
          <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Budget</label>
          <select
            value={budget}
            onChange={(e) => setBudget(e.target.value)}
            className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 focus:ring-2 focus:ring-primary/20 focus:border-primary"
          >
            <option value="ECONOMY">Economy</option>
            <option value="MEDIUM">Medium</option>
            <option value="LUXURY">Luxury</option>
          </select>
        </div>
      </div>

      <div className="space-y-2">
        <button
          type="button"
          disabled={busy !== null || catalog.length === 0}
          onClick={handleFurnish}
          className="w-full btn-primary !py-2 text-xs flex items-center justify-center gap-2 rounded-xl shadow-sm shadow-primary/20 disabled:opacity-50"
        >
          {busy === 'furnish' ? (
            <LoaderCircle className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Wand2 className="w-3.5 h-3.5" />
          )}
          Auto-Furnish Room
        </button>

        <button
          type="button"
          disabled={busy !== null}
          onClick={handleOptimize}
          className="w-full btn-outline !py-2 text-xs flex items-center justify-center gap-2 rounded-xl border-slate-200 hover:bg-slate-100 disabled:opacity-50"
        >
          {busy === 'optimize' ? (
            <LoaderCircle className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <LayoutGrid className="w-3.5 h-3.5" />
          )}
          Optimize Clearances
        </button>

        {hasFix && (
          <button
            type="button"
            onClick={() => {
              onApplySuggestion();
              push('you', 'Apply placement fix');
              push('ai', 'Applied the highlighted placement fix.');
            }}
            className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 transition-colors flex items-center justify-center gap-2"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Apply Suggested Fix
          </button>
        )}
      </div>

      <p className="mt-2 text-[10px] text-slate-400 text-center">
        Dimensions: {lengthFt} × {widthFt} × {heightFt} ft · {items.length} pieces
      </p>
    </div>
  );
};
