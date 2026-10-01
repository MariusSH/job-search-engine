import React, { useState, useEffect } from "react";
import axios from "axios";
import toast from "react-hot-toast";

const API = process.env.REACT_APP_API_URL || "";

export default function JobPreferences({ cvData, parsing, parsePromise, onSubmit, onBack }) {
  const [inputValue, setInputValue] = useState("");
  const [locations, setLocations] = useState([]);
  const [locationInput, setLocationInput] = useState("");
  const [workModes, setWorkModes] = useState(["hybrid"]);
  const [salaryMin, setSalaryMin] = useState("");
  const [suggestions, setSuggestions] = useState([]);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);
  const [jobTitles, setJobTitles] = useState([]);

  // Search region & portal state.
  // selectedCountries is now derived from the location field:
  //   - empty location → all countries (search everywhere)
  //   - specific location → only countries matching that location + "global"
  // The country chips remain interactive so the user can refine the auto-detection.
  const [portalData, setPortalData] = useState({ global: [], switzerland: [], countries: [] });
  const [selectedCountries, setSelectedCountries] = useState([]);
  const [removedPortals, setRemovedPortals] = useState([]); // portals user explicitly turned off
  const [addedPortals, setAddedPortals] = useState([]); // extra portals user explicitly turned on
  const [showAllPortals, setShowAllPortals] = useState(false);

  useEffect(() => {
    axios.get(`${API}/api/jobs/portals`).then(({ data }) => {
      setPortalData(data);
    }).catch(() => {});
  }, []);

  // Sync selectedCountries with the location field as the user types.
  //   - empty location AND empty cv.location → all countries (search everywhere)
  //   - location specified → countries matching that location + "global" (so cross-country
  //     portals like Remotive/Greenhouse still fire)
  // The user can still uncheck individual chips/portals after this auto-sync runs.
  const LOCATION_TO_COUNTRY = [
    [/switzerland|schweiz|suisse|svizzera|z[üu]rich|geneva|gen[èe]ve|lausanne|bern|basel|lugano|luzern|lucerne|vaud|fribourg|neuch[âa]tel|ticino|romandie/i, "switzerland"],
    [/france|paris|lyon|marseille|toulouse|nantes|bordeaux|lille|strasbourg|nice/i,                       "france"],
    [/germany|deutschland|berlin|munich|münchen|hamburg|frankfurt|cologne|köln|stuttgart/i,                "germany"],
    [/united kingdom|england|london|manchester|edinburgh|glasgow|bristol|cambridge|oxford|\buk\b/i,        "uk"],
    [/united states|new york|nyc|san francisco|seattle|boston|chicago|austin|denver|\busa\b|\bus\b/i,      "usa"],
    [/netherlands|amsterdam|rotterdam|utrecht|the hague|eindhoven/i,                                       "netherlands"],
    [/canada|toronto|vancouver|montreal|ottawa|calgary/i,                                                  "canada"],
    [/spain|madrid|barcelona|valencia|seville|sevilla/i,                                                   "spain"],
    [/italy|rome|milan|turin|naples|florence|bologna/i,                                                    "italy"],
  ];
  useEffect(() => {
    if (!portalData.countries?.length) return;
    const inputs = [...locations, cvData?.location || ""].filter(Boolean);

    if (inputs.length === 0) {
      // Empty location → search all portals from all countries we have access to.
      setSelectedCountries(portalData.countries.map((c) => c.id));
      // Reset any manual overrides — user hasn't expressed a preference yet.
      setRemovedPortals([]);
      setAddedPortals([]);
      return;
    }

    // Location specified → narrow to detected countries + always-include "global".
    const detected = new Set(["global"]);
    for (const loc of inputs) {
      for (const [pattern, country] of LOCATION_TO_COUNTRY) {
        if (pattern.test(loc)) detected.add(country);
      }
    }
    setSelectedCountries(Array.from(detected));
    setRemovedPortals([]);
    setAddedPortals([]);
  }, [locations, cvData?.location, portalData.countries]);

  // Prefetch suggestions in the background once CV is ready, so clicking the
  // Suggest button feels instant. Only runs once per session, and only if the
  // user hasn't already typed any titles.
  const [prefetched, setPrefetched] = useState(false);
  useEffect(() => {
    if (prefetched) return;
    if (suggestions.length > 0) return;
    if (jobTitles.length > 0) return; // user is already typing titles, don't surprise them
    if (!cvData) return;
    if (cvData._parsing) return; // wait for AI parse to finish first
    if (!(cvData.skills?.length || cvData.experience?.length || cvData._rawText)) return;
    setPrefetched(true);
    axios
      .post(`${API}/api/jobs/suggest-titles`, { cvData, userInterests: [] })
      .then(({ data }) => {
        if ((data.suggestions || []).length > 0) setSuggestions(data.suggestions);
      })
      .catch(() => { /* silent — user can still click the button */ });
  }, [cvData, prefetched, suggestions.length, jobTitles.length]);

  const addTitle = (title) => {
    const trimmed = title.trim();
    if (trimmed && !jobTitles.includes(trimmed)) {
      setJobTitles((prev) => [...prev, trimmed]);
    }
  };

  const removeTitle = (title) => {
    setJobTitles((prev) => prev.filter((t) => t !== title));
  };

  const handleInputKeyDown = (e) => {
    if (e.key === "Enter" && inputValue.trim()) {
      e.preventDefault();
      inputValue.split(",").forEach((t) => addTitle(t));
      setInputValue("");
    }
  };

  const fetchSuggestions = async () => {
    setLoadingSuggestions(true);
    try {
      // Wait for the background CV parse if it's still running — without skills/experience
      // the AI has nothing to work from and returns no suggestions.
      let resolvedCvData = cvData;
      if (cvData?._parsing && parsePromise) {
        toast.loading("Waiting for CV analysis…", { id: "suggest-wait" });
        const aiParsed = await parsePromise;
        toast.dismiss("suggest-wait");
        if (aiParsed) resolvedCvData = { ...aiParsed, _fileId: cvData._fileId, _rawText: aiParsed._rawText || cvData._rawText };
      }
      const { data } = await axios.post(`${API}/api/jobs/suggest-titles`, {
        cvData: resolvedCvData,
        userInterests: jobTitles.length > 0 ? jobTitles : [],
      });
      const suggested = data.suggestions || [];
      setSuggestions(suggested);
      if (suggested.length === 0) {
        toast("No suggestions returned — try adding a job title manually", { icon: "ℹ️" });
      }
    } catch (err) {
      toast.error("Could not fetch suggestions: " + (err.response?.data?.error || err.message));
    } finally {
      setLoadingSuggestions(false);
    }
  };

  // All portals flat list for display
  const allGlobal = portalData.global || [];
  const allSwiss = portalData.switzerland || [];

  // Auto-selected from countries, minus removed, plus added
  const autoGlobalIds = allGlobal
    .filter((p) => {
      const pc = p.countries || (p.country ? [p.country] : []);
      return pc.some((c) => selectedCountries.includes(c));
    })
    .map((p) => p.id);
  const autoSwissIds = selectedCountries.includes("switzerland") ? allSwiss.map((p) => p.id) : [];

  const activePortalIds = [...new Set([...autoGlobalIds, ...addedPortals.filter((id) => allGlobal.some((p) => p.id === id))])]
    .filter((id) => !removedPortals.includes(id));
  const activeSwissIds = [...new Set([...autoSwissIds, ...addedPortals.filter((id) => allSwiss.some((p) => p.id === id))])]
    .filter((id) => !removedPortals.includes(id));

  const isPortalActive = (id) => activePortalIds.includes(id) || activeSwissIds.includes(id);

  const toggleCountry = (countryId) => {
    setSelectedCountries((prev) =>
      prev.includes(countryId) ? prev.filter((c) => c !== countryId) : [...prev, countryId]
    );
    // Reset manual overrides for portals in this country
    setRemovedPortals([]);
    setAddedPortals([]);
  };

  const togglePortal = (id) => {
    if (isPortalActive(id)) {
      // Deactivate: add to removed, remove from added
      setRemovedPortals((prev) => [...prev, id]);
      setAddedPortals((prev) => prev.filter((p) => p !== id));
    } else {
      // Activate: add to added, remove from removed
      setAddedPortals((prev) => [...prev, id]);
      setRemovedPortals((prev) => prev.filter((p) => p !== id));
    }
  };

  const totalActive = activePortalIds.length + activeSwissIds.length;

  const handleSubmit = () => {
    if (jobTitles.length === 0) {
      toast.error("Please add at least one job title");
      return;
    }
    onSubmit({
      jobTitles,
      locations,
      workModes,
      salaryMin,
      portals: activePortalIds,
      swissPortals: activeSwissIds,
    });
  };

  return (
    <div className="card">
      <h2 className="card-title">Job Preferences</h2>
      <p className="card-subtitle">
        Add job titles you're interested in, or let AI suggest roles based on your profile.
      </p>

      {/* Unified job title input */}
      <div className="form-group">
        <label className="label">Job titles</label>

        {jobTitles.length > 0 && (
          <div className="flex wrap gap-2" style={{ marginBottom: 8 }}>
            {jobTitles.map((t) => (
              <span key={t} className="tag tag-accent"
                style={{ display: "inline-flex", alignItems: "center", gap: 6, cursor: "default" }}>
                {t}
                <span style={{ cursor: "pointer", opacity: 0.7, fontWeight: "bold", fontSize: 14, lineHeight: 1 }}
                  onClick={() => removeTitle(t)}>x</span>
              </span>
            ))}
            <button className="btn btn-ghost" style={{ padding: "2px 8px", fontSize: 12 }}
              onClick={() => setJobTitles([])}>Clear all</button>
          </div>
        )}

        <div className="flex gap-2">
          <input className="input"
            placeholder={jobTitles.length === 0
              ? "e.g. Data Scientist, ML Engineer, Product Manager"
              : "Add another title..."}
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            onKeyDown={handleInputKeyDown}
          />
          {inputValue.trim() ? (
            <button className="btn btn-secondary" onClick={() => {
              inputValue.split(",").forEach((t) => addTitle(t));
              setInputValue("");
            }}>Add</button>
          ) : (
            <button className="btn btn-secondary" onClick={fetchSuggestions} disabled={loadingSuggestions}>
              {loadingSuggestions ? <span className="spinner" /> : "Suggest"}
            </button>
          )}
        </div>
        <p className="text-sm text-muted" style={{ marginTop: 6 }}>
          Type and press Enter to add, or click Suggest for AI recommendations
        </p>
      </div>

      {/* AI suggestions */}
      {suggestions.length > 0 && (
        <div className="form-group">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
            <label className="label" style={{ margin: 0 }}>Suggested roles</label>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <button className="btn btn-ghost" style={{ padding: "2px 8px", fontSize: 12 }}
                onClick={() => {
                  const unselected = suggestions.filter((s) => !jobTitles.includes(s.title));
                  if (unselected.length > 0) unselected.forEach((s) => addTitle(s.title));
                  else suggestions.forEach((s) => removeTitle(s.title));
                }}>
                {suggestions.every((s) => jobTitles.includes(s.title)) ? "Remove all" : "Add all"}
              </button>
              <button className="btn btn-ghost" style={{ padding: "2px 6px", fontSize: 14, lineHeight: 1 }}
                onClick={() => setSuggestions([])} title="Dismiss suggestions">x</button>
            </div>
          </div>
          <div className="flex wrap gap-2">
            {suggestions.map((s, i) => {
              const isAdded = jobTitles.includes(s.title);
              return (
                <button key={i} className={`tag ${isAdded ? "tag-accent" : ""}`}
                  style={{ cursor: "pointer", transition: "all 0.15s", opacity: isAdded ? 0.5 : 1 }}
                  onClick={() => isAdded ? removeTitle(s.title) : addTitle(s.title)}
                  title={s.reason}>
                  {isAdded ? "✓ " : "+"} {s.title}
                  <span style={{ opacity: 0.6, fontSize: 11 }}> {s.matchScore}%</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
        <div className="form-group">
          <label className="label">Preferred locations</label>
          {locations.length > 0 && (
            <div className="flex wrap gap-2" style={{ marginBottom: 8 }}>
              {locations.map((loc) => (
                <span key={loc} className="tag tag-accent"
                  style={{ display: "inline-flex", alignItems: "center", gap: 6, cursor: "default" }}>
                  {loc}
                  <span style={{ cursor: "pointer", opacity: 0.7, fontWeight: "bold", fontSize: 14, lineHeight: 1 }}
                    onClick={() => setLocations((prev) => prev.filter((l) => l !== loc))}>x</span>
                </span>
              ))}
            </div>
          )}
          <input className="input"
            placeholder={locations.length === 0 ? "e.g. Paris, London, Zurich" : "Add another location..."}
            value={locationInput}
            onChange={(e) => setLocationInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && locationInput.trim()) {
                e.preventDefault();
                locationInput.split(",").forEach((l) => {
                  const trimmed = l.trim();
                  if (trimmed && !locations.includes(trimmed)) setLocations((prev) => [...prev, trimmed]);
                });
                setLocationInput("");
              }
            }}
          />
          <p className="text-sm text-muted" style={{ marginTop: 6 }}>Press Enter to add</p>
        </div>

        <div className="form-group">
          <label className="label">Work mode</label>
          <div className="flex wrap gap-2">
            {[
              { value: "onsite", label: "On-site" },
              { value: "hybrid", label: "Hybrid" },
              { value: "remote", label: "Remote" },
            ].map((mode) => {
              const isSelected = workModes.includes(mode.value);
              return (
                <button key={mode.value} className={`tag ${isSelected ? "tag-accent" : ""}`}
                  style={{ cursor: "pointer", transition: "all 0.15s", padding: "6px 14px", fontSize: 13 }}
                  onClick={() => setWorkModes((prev) =>
                    isSelected
                      ? prev.length > 1 ? prev.filter((m) => m !== mode.value) : prev
                      : [...prev, mode.value]
                  )}>
                  {isSelected ? "✓ " : ""}{mode.label}
                </button>
              );
            })}
          </div>
          <p className="text-sm text-muted" style={{ marginTop: 6 }}>Select one or more</p>
        </div>
      </div>

      <div className="form-group">
        <label className="label">Minimum salary (optional)</label>
        <input className="input" placeholder="e.g. 60000" type="number"
          value={salaryMin} onChange={(e) => setSalaryMin(e.target.value)} />
      </div>

      {/* Search regions & portals */}
      <div className="form-group">
        <label className="label">Where to search</label>
        <p className="text-sm text-muted" style={{ marginTop: -4, marginBottom: 10 }}>
          {locations.length === 0 && !cvData?.location
            ? "Searching all portals worldwide — add a location above to narrow down."
            : `Auto-narrowed to portals matching your location${locations.length || cvData?.location ? "" : ""}. Tick chips to add countries, untick portals to refine.`}
        </p>

        {/* Region chips */}
        <div className="flex wrap gap-2" style={{ marginBottom: 12 }}>
          {(portalData.countries || []).map((c) => {
            const isOn = selectedCountries.includes(c.id);
            return (
              <button key={c.id}
                style={{
                  display: "inline-flex", alignItems: "center", gap: 6,
                  padding: "7px 14px", borderRadius: 8, fontSize: 13, fontWeight: 500,
                  cursor: "pointer", transition: "all 0.15s",
                  border: `1.5px solid ${isOn ? "var(--accent)" : "var(--border)"}`,
                  background: isOn ? "var(--accent-glow)" : "var(--bg-elevated)",
                  color: isOn ? "var(--accent-bright)" : "var(--text-secondary)",
                }}
                onClick={() => toggleCountry(c.id)}>
                <span style={{ fontSize: 15 }}>{c.flag}</span>
                <span>{c.label}</span>
              </button>
            );
          })}
        </div>

        {/* Portals grouped by country.
            All country sections are always visible — country chips above are a
            "select all portals in this country" shortcut, not a visibility filter.
            That way you can pick a single portal (e.g. jobs.ch) without having to
            select its country chip first. */}
        <div style={{ background: "var(--bg-elevated)", border: "1px solid var(--border)", borderRadius: "var(--radius)", padding: 12, display: "flex", flexDirection: "column", gap: 12 }}>
          {(portalData.countries || []).map((countryMeta) => {
            const countryId = countryMeta.id;

            const countryGlobalPortals = allGlobal.filter((p) => {
              const pc = p.countries || (p.country ? [p.country] : []);
              return pc.includes(countryId);
            });
            const countrySwissPortals = countryId === "switzerland" ? allSwiss : [];
            const allForCountry = [...countryGlobalPortals, ...countrySwissPortals];
            if (allForCountry.length === 0) return null;

            const isCountrySelected = selectedCountries.includes(countryId);

            const portalBtn = (p) => {
              const isOn = isPortalActive(p.id);
              return (
                <label key={p.id}
                  style={{
                    display: "inline-flex", alignItems: "center", gap: 6,
                    padding: "5px 10px", borderRadius: 6, fontSize: 12,
                    cursor: "pointer", userSelect: "none",
                  }}
                  title={p.note || p.name}>
                  <input type="checkbox" checked={isOn}
                    onChange={() => togglePortal(p.id)}
                    style={{ accentColor: "var(--accent)", width: 14, height: 14, cursor: "pointer" }} />
                  <span style={{ color: isOn ? "var(--text-primary)" : "var(--text-muted)" }}>
                    {p.name}
                  </span>
                </label>
              );
            };

            return (
              <div key={countryId} style={{ paddingBottom: 10, borderBottom: "1px solid var(--border)", opacity: isCountrySelected ? 1 : 0.65 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6 }}>
                  <span style={{ fontSize: 15 }}>{countryMeta.flag}</span>
                  <span style={{ fontSize: 12, fontWeight: 600, color: "var(--text-primary)" }}>{countryMeta.label}</span>
                  {!isCountrySelected && (
                    <span style={{ fontSize: 10, color: "var(--text-muted)", fontStyle: "italic" }}>
                      — tick portals individually, or click the chip above to enable all
                    </span>
                  )}
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "2px 12px" }}>
                  {countryGlobalPortals.map(portalBtn)}
                  {countrySwissPortals.map(portalBtn)}
                </div>
              </div>
            );
          })}
          <div style={{ fontSize: 11, color: "var(--text-muted)", borderTop: "1px solid var(--border)", paddingTop: 8 }}>
            {totalActive} job site{totalActive !== 1 ? "s" : ""} selected
          </div>
        </div>
      </div>

      <div className="flex gap-3">
        <button className="btn btn-ghost" onClick={onBack}>← Back</button>
        <button className="btn btn-primary" onClick={handleSubmit}>
          Search Jobs →
        </button>
      </div>
    </div>
  );
}
