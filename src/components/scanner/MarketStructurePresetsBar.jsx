import React, { useState, useEffect, useCallback } from "react";
import { Bookmark, Trash2, Plus, Check, BookmarkCheck } from "lucide-react";
import { useToast } from "@/components/ui/use-toast";
import { base44 } from "@/api/base44Client";
import LoadError from "@/components/trade/LoadError";

export default function MarketStructurePresetsBar({ settings, onApplyPreset }) {
  const { toast } = useToast();
  const [presets, setPresets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [activePresetId, setActivePresetId] = useState(null);
  const [showSaveInput, setShowSaveInput] = useState(false);
  const [newName, setNewName] = useState("");

  const loadPresets = useCallback(async () => {
    try {
      const res = await base44.entities.MarketStructurePreset.list("-created_date", 50);
      setPresets(res || []);
      setLoadFailed(false);
    } catch {
      setPresets([]);
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPresets();
  }, [loadPresets]);

  const handleSave = async () => {
    if (!newName.trim() || !settings) return;
    try {
      const preset = await base44.entities.MarketStructurePreset.create({
        name: newName.trim(),
        description: "",
        config: { ...settings },
      });
      setPresets((prev) => [preset, ...prev]);
      setActivePresetId(preset.id);
      setNewName("");
      setShowSaveInput(false);
      toast({ title: "Preset Saved", description: `"${preset.name}" saved.`, duration: 2000 });
    } catch (e) {
      toast({ title: "Save failed", description: e.message, variant: "destructive" });
    }
  };

  const handleApply = async (preset) => {
    if (!preset?.config) return;
    try {
      const res = await base44.functions.invoke("marketStructureScanner", {
        action: "settings",
        update: { ...preset.config },
      });
      if (res?.data?.settings) {
        onApplyPreset(res.data.settings);
        setActivePresetId(preset.id);
        toast({ title: "Preset Loaded", description: `"${preset.name}" applied.`, duration: 2000 });
      }
    } catch (e) {
      toast({ title: "Load failed", description: e.message, variant: "destructive" });
    }
  };

  const handleDelete = async (presetId, presetName) => {
    try {
      await base44.entities.MarketStructurePreset.delete(presetId);
      setPresets((prev) => prev.filter((p) => p.id !== presetId));
      if (activePresetId === presetId) setActivePresetId(null);
      toast({ title: "Preset Deleted", description: `"${presetName}" removed.`, duration: 2000 });
    } catch (e) {
      toast({ title: "Delete failed", description: e.message, variant: "destructive" });
    }
  };

  if (loading) {
    return (
      <div className="flex items-center gap-2 py-1.5 text-xs font-mono text-white/60">
        <Bookmark className="w-3 h-3" /> Loading presets…
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <p className="text-xs text-white/60">Tapping a preset replaces the scanner settings right away, including the automatic orders setting saved in it.</p>

      {loadFailed ? (
        <LoadError title="Presets did not load" onRetry={loadPresets} />
      ) : presets.length === 0 && !showSaveInput ? (
        <p className="text-xs text-white/60">No saved presets yet.</p>
      ) : (
        <div className="space-y-1 max-h-60 overflow-y-auto">
          {presets.map((preset) => (
            <div
              key={preset.id}
              className={`flex items-center justify-between rounded-md pl-3 border transition-all ${
                activePresetId === preset.id
                  ? "border-[#F5C542]/40 bg-[#F5C542]/5"
                  : "border-white/8 bg-white/[0.02]"
              }`}
            >
              <button
                onClick={() => handleApply(preset)}
                type="button"
                aria-pressed={activePresetId === preset.id}
                className="flex items-center gap-2 min-w-0 flex-1 min-h-11 text-left"
              >
                {activePresetId === preset.id ? (
                  <BookmarkCheck className="w-3 h-3 text-[#F5C542] flex-shrink-0" />
                ) : (
                  <Bookmark className="w-3 h-3 text-white/40 flex-shrink-0" />
                )}
                <span className={`text-xs font-mono truncate ${activePresetId === preset.id ? "text-[#F5C542]" : "text-white/70"}`}>
                  {preset.name}
                </span>
              </button>
              <button
                onClick={() => handleDelete(preset.id, preset.name)}
                type="button"
                aria-label={`Delete preset ${preset.name}`}
                className="w-11 h-11 ml-2 flex items-center justify-center text-white/60 hover:text-[#F4606F] transition-colors flex-shrink-0"
              >
                <Trash2 className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      )}

      {showSaveInput ? (
        <div className="flex gap-1.5">
          <input
            type="text"
            value={newName}
            autoFocus
            aria-label="Preset name"
            placeholder="Preset name…"
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") handleSave(); if (e.key === "Escape") setShowSaveInput(false); }}
            className="flex-1 min-w-0 h-11 bg-white/5 border border-white/10 rounded-md px-3 text-base font-mono text-white focus:outline-none focus:border-[#F5C542]/50"
          />
          <button
            onClick={handleSave}
            disabled={!newName.trim()}
            type="button"
            aria-label="Save preset"
            className="w-11 h-11 flex items-center justify-center rounded-md text-xs font-mono font-bold bg-[#F5C542]/10 text-[#F5C542] border border-[#F5C542]/30 disabled:opacity-30"
          >
            <Check className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      ) : (
        <button
          onClick={() => setShowSaveInput(true)}
          type="button"
          className="flex items-center gap-1.5 min-h-11 text-xs font-mono text-[#F5C542] hover:text-[#F5C542] transition-colors"
        >
          <Plus className="w-3 h-3" />
          <span>Save current as preset</span>
        </button>
      )}
    </div>
  );
}