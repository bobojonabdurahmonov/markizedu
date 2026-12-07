import React, { useEffect, useMemo, useRef, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import api from "../api";
import "./TestPage.css";

/* ───────── helpers: admin formatiga moslash ───────── */

// "## Sarlavha" -> heading, "[A] matn" -> harfli paragraf
function parsePassageContent(content) {
  return String(content || "")
    .split(/\n\s*\n/)
    .map((c) => c.trim())
    .filter(Boolean)
    .map((chunk) => {
      if (chunk.startsWith("## ")) return { type: "heading", text: chunk.slice(3).trim() };
      const m = chunk.match(/^\[([A-Z])\]\s*([\s\S]*)$/);
      return m
        ? { type: "paragraph", label: m[1], text: m[2] }
        : { type: "paragraph", label: null, text: chunk };
    });
}

// "B. matn" yoki "ii. matn" -> { key, text }; oddiy "TRUE" / "A" -> key = text
function splitOption(option) {
  const s =
    typeof option === "string" ? option : String(option?.label ?? option?.value ?? "");
  const m = s.match(/^([A-Za-z]|[ivxlcdm]+)\.\s+([\s\S]*)$/);
  return m ? { key: m[1], text: m[2] } : { key: s, text: s };
}

// Summary Completion: instructions ichidan [[SUMMARY]] ni ajratib oladi
function splitInstructions(group) {
  const raw = String(group.instructions || "");
  const i = raw.indexOf("[[SUMMARY]]");
  if (i < 0) return { instructions: raw.trim(), summary: "" };
  return {
    instructions: raw.slice(0, i).trim(),
    summary: raw.slice(i + "[[SUMMARY]]".length).trim(),
  };
}

const normType = (t) => String(t || "").toLowerCase().replace(/[\s-]+/g, "_");

function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export default function TestPage() {
  const { testId, passageNumber } = useParams();
  const navigate = useNavigate();
  const isFull = passageNumber === undefined;

  const [test, setTest] = useState(null);
  const [answers, setAnswers] = useState({});
  const [remaining, setRemaining] = useState(60 * 60);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);

  const [split, setSplit] = useState(50);
  const [fontSize, setFontSize] = useState("medium");
  const [theme, setTheme] = useState("dark");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [started, setStarted] = useState(false);
  const [markedWords, setMarkedWords] = useState([]);
  const [markMenu, setMarkMenu] = useState(null);

  const [warningCount, setWarningCount] = useState(0);
  const [warningMessage, setWarningMessage] = useState("");
  const [showWarning, setShowWarning] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [activePassageNumber, setActivePassageNumber] = useState(
    Number(passageNumber) || 1
  );

  const awayRef = useRef(false);
  const warningCountRef = useRef(0);
  const submitTestRef = useRef(null);

  const passages = test?.passages || [];

  const visiblePassages = isFull
  ? passages.filter(
      (p) => Number(p.number) === activePassageNumber
    )
  : passages;

  const questions = useMemo(
    () =>
      passages.flatMap((passage) =>
        (passage.question_groups || []).flatMap((group) =>
          (group.questions || []).map((question) => ({ ...question, group, passage }))
        )
      ),
    [passages]
  );

  const answeredCount = questions.filter(
    (q) => String(answers[q.id] ?? "").trim() !== ""
  ).length;

  const setAnswer = (id, value) => setAnswers((prev) => ({ ...prev, [id]: value }));

  /* ───────── start / countdown ───────── */
  async function handleStartTest() {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      }
    } catch (err) {
      console.log("Fullscreen ochilmadi:", err);
    }
    setCountdown(1);
  }

  useEffect(() => {
    if (loading || !test || result || started || countdown === 0) return;

    if (countdown < 4) {
      const timer = setTimeout(() => setCountdown((prev) => prev + 1), 1000);
      return () => clearTimeout(timer);
    }

    const timer = setTimeout(() => {
      setStarted(true);
      setCountdown(null);
    }, 800);
    return () => clearTimeout(timer);
  }, [loading, test, result, started, countdown]);

  useEffect(() => {
    const handleKeyDown = (event) => {
      const key = event.key.toLowerCase();
      if (
        event.key === "F12" ||
        event.key === "F5" ||
        (event.ctrlKey && key === "r") ||
        (event.ctrlKey && event.shiftKey && key === "r")
      ) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, []);

  function scrollToQuestion(questionId) {
    const el =
      document.getElementById(`qrow-${questionId}`) ||
      document.getElementById(`q-${questionId}`);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  /* ───────── marking (paragraf bo'yicha) ───────── */
  function blockElementOf(node) {
    const el = node?.nodeType === 3 ? node.parentElement : node;
    return el?.closest?.("[data-block]") || null;
  }

  function handlePassageContextMenu(event, passage) {
    event.preventDefault();

    const selection = window.getSelection();
    if (selection && selection.rangeCount && selection.toString().trim()) {
      const range = selection.getRangeAt(0);
      const startEl = blockElementOf(range.startContainer);
      const endEl = blockElementOf(range.endContainer);

      // faqat bitta paragraf ichidagi belgilashga ruxsat
      if (!startEl || startEl !== endEl) {
        setMarkMenu(null);
        return;
      }

      const preRange = range.cloneRange();
      preRange.selectNodeContents(startEl);
      preRange.setEnd(range.startContainer, range.startOffset);

      const start = preRange.toString().length;
      const end = start + range.toString().length;

      setMarkMenu({
        x: event.clientX,
        y: event.clientY,
        action: "mark",
        passageId: passage.id,
        block: Number(startEl.dataset.block),
        start,
        end,
      });
      return;
    }

    const markedElement = event.target.closest?.(".marked-word");
    if (markedElement) {
      setMarkMenu({
        x: event.clientX,
        y: event.clientY,
        action: "remove",
        markId: markedElement.dataset.markId,
      });
    } else {
      setMarkMenu(null);
    }
  }

  function addMark() {
    if (!markMenu || markMenu.action !== "mark") return;
    const { passageId, block, start, end } = markMenu;
    if (start >= end) return;

    setMarkedWords((prev) => [
      // ustma-ust tushgan eski belgilar olib tashlanadi
      ...prev.filter(
        (m) =>
          !(m.passageId === passageId && m.block === block && m.start < end && m.end > start)
      ),
      { id: `${Date.now()}-${Math.random()}`, passageId, block, start, end },
    ]);

    window.getSelection()?.removeAllRanges();
    setMarkMenu(null);
  }

  function removeMark() {
    if (!markMenu || markMenu.action !== "remove") return;
    setMarkedWords((prev) => prev.filter((m) => m.id !== markMenu.markId));
    setMarkMenu(null);
  }

  /* ───────── load ───────── */
  useEffect(() => {
    let cancelled = false;

    async function loadTest() {
      setLoading(true);
      setError("");

      try {
        let data;
        let duration;

        if (isFull) {
          const response = await api.get(`reading/tests/${testId}/full/`);
          data = response.data;
          duration = data.duration_minutes || 60;
        } else {
          const response = await api.get(`reading/tests/${testId}/`);
          const selected = response.data.passages?.find(
            (p) => Number(p.number) === Number(passageNumber)
          );
          if (!selected) throw new Error("Bu passage topilmadi.");

          data = { ...response.data, passages: [selected] };
          duration = selected.duration_minutes || 20;
        }

        if (cancelled) return;
        setTest(data);
        setActivePassageNumber(
          Number(data.passages?.[0]?.number) || Number(passageNumber) || 1
        );
        setRemaining(duration * 60);
      } catch (err) {
        if (!cancelled) {
          setError(
            err.response?.data?.detail || err.message || "Testni yuklashda xatolik yuz berdi."
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadTest();
    return () => {
      cancelled = true;
    };
  }, [testId, passageNumber, isFull]);

  /* ───────── timer ───────── */
  useEffect(() => {
    if (!started || loading || result) return;

    const timer = setInterval(() => {
      setRemaining((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          setTimeout(() => submitTestRef.current?.(), 0);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [started, loading, result]);

  /* ───────── submit ───────── */
  async function submitTest() {
    if (submitting || result || !test) return;

    setSubmitting(true);
    setError("");

    try {
      const payload = {
        answers,
        ...(isFull ? { test_id: Number(testId) } : { passage_id: passages[0].id }),
      };
      const response = await api.post("reading/submit/", payload);
      setResult(response.data);
    } catch (err) {
      setError(err.response?.data?.detail || "Natijani saqlashda xatolik yuz berdi.");
    } finally {
      setSubmitting(false);
    }
  }
  submitTestRef.current = submitTest;

  /* ───────── anti-cheat warnings ───────── */
  useEffect(() => {
    if (loading || result || !test || !started) return;

    function warnUser(reason = "tab") {
      if (awayRef.current) return;
      awayRef.current = true;

      const nextCount = warningCountRef.current + 1;
      warningCountRef.current = nextCount;
      setWarningCount(nextCount);

      if (nextCount === 1) {
        setWarningMessage(
          reason === "fullscreen"
            ? "Test vaqtida fullscreen rejimidan chiqish mumkin emas. Iltimos, fullscreen rejimiga qayting va testni davom ettiring."
            : "Iltimos, test vaqtida boshqa tab yoki oynalarga o'tmang. Tashqi omillardan foydalanmang!"
        );
        setShowWarning(true);
        return;
      }

      setWarningMessage("Ikkinchi ogohlantirish qayd etildi. Test avtomatik topshirilmoqda.");
      setShowWarning(true);
      submitTestRef.current?.();
    }

    const handleVisibilityChange = () => {
      if (document.hidden) warnUser("tab");
      else if (document.hasFocus()) awayRef.current = false;
    };
    const handleBlur = () => warnUser("tab");
    const handleFocus = () => {
      if (!document.hidden && document.fullscreenElement) awayRef.current = false;
    };
    const handleFullscreenChange = () => {
      if (!document.fullscreenElement) warnUser("fullscreen");
      else awayRef.current = false;
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    window.addEventListener("blur", handleBlur);
    window.addEventListener("focus", handleFocus);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      window.removeEventListener("blur", handleBlur);
      window.removeEventListener("focus", handleFocus);
    };
  }, [loading, result, test, started]);

  useEffect(() => {
    if (result && document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
  }, [result]);

  /* ───────── passage render ───────── */
  function renderBlockText(passageId, blockIndex, text) {
    const marks = markedWords
      .filter((m) => m.passageId === passageId && m.block === blockIndex)
      .sort((a, b) => a.start - b.start);

    const parts = [];
    let cursor = 0;

    marks.forEach((mark) => {
      if (mark.start < cursor || mark.end > text.length) return;
      parts.push(text.slice(cursor, mark.start));
      parts.push(
        <mark key={mark.id} className="marked-word" data-mark-id={mark.id}>
          {text.slice(mark.start, mark.end)}
        </mark>
      );
      cursor = mark.end;
    });
    parts.push(text.slice(cursor));
    return parts;
  }

  function renderPassage(passage) {
    return parsePassageContent(passage.content).map((b, i) =>
      b.type === "heading" ? (
        <h4 className="passage-subheading" key={i}>
          {b.text}
        </h4>
      ) : (
        <p className="passage-para" key={i}>
          {b.label && <span className="para-label">{b.label}</span>}
          <span className="para-text" data-block={i}>
            {renderBlockText(passage.id, i, b.text)}
          </span>
        </p>
      )
    );
  }

  /* ───────── question render ───────── */
  function renderInlineInput(question, extraClass = "") {
    return (
      <input
        id={`q-${question.id}`}
        className={`sentence-inline-input ${extraClass}`}
        type="text"
        value={answers[question.id] ?? ""}
        readOnly={reviewing}
        disabled={reviewing}
        autoComplete="off"
        aria-label={`Question ${question.number} answer`}
        placeholder={String(question.number)}
        onChange={(e) => setAnswer(question.id, e.target.value)}
      />
    );
  }

  function renderSentencePrompt(question) {
    const prompt = String(question.prompt || "");
    const blankPattern = /(\{\{blank\}\}|_{3,}|\[blank\])/gi;
    const parts = prompt.split(blankPattern);

    if (parts.length === 1) {
      return (
        <>
          <span>{prompt} </span>
          {renderInlineInput(question)}
        </>
      );
    }

    let inserted = false;
    return parts.map((part, index) => {
      if (/^(\{\{blank\}\}|_{3,}|\[blank\])$/i.test(part)) {
        if (inserted) return null;
        inserted = true;
        return <React.Fragment key={index}>{renderInlineInput(question)}</React.Fragment>;
      }
      return <React.Fragment key={index}>{part}</React.Fragment>;
    });
  }

  function renderSummary(group, summaryText) {
    const parts = summaryText.split(/\[(\d+)\]/);
    return (
      <div className="summary-box">
        {parts.map((part, i) => {
          if (i % 2 === 0) return <React.Fragment key={i}>{part}</React.Fragment>;
          const q = (group.questions || []).find((x) => Number(x.number) === Number(part));
          return q ? (
            <span id={`qrow-${q.id}`} key={i}>
              {renderInlineInput(q)}
            </span>
          ) : (
            <b key={i}>({part})</b>
          );
        })}
      </div>
    );
  }

  function renderRadioQuestion(question) {
    const current = answers[question.id] ?? "";
    return (
      <div className="cdi-question" id={`qrow-${question.id}`} key={question.id}>
        <div className="question-prompt">
          <span className="question-number">{question.number}.</span>
          <span>{question.prompt}</span>
        </div>
        <div className="radio-list">
          {(question.options || []).map((option, i) => {
            const { key, text } = splitOption(option);
            const showKey = key !== text;
            return (
              <label className={`radio-option ${current === key ? "checked" : ""}`} key={i}>
                <input
                  type="radio"
                  name={`q-${question.id}`}
                  value={key}
                  checked={current === key}
                  disabled={reviewing}
                  onChange={() => setAnswer(question.id, key)}
                />
                {showKey && <b>{key}</b>}
                <span>{text}</span>
              </label>
            );
          })}
        </div>
      </div>
    );
  }

  function renderSelectQuestion(question, labelText) {
    const options = (question.options || []).map(splitOption);
    return (
      <div className="cdi-question" id={`qrow-${question.id}`} key={question.id}>
        <label htmlFor={`q-${question.id}`}>
          <span className="question-number">{question.number}.</span>
          <span>{labelText ?? question.prompt}</span>
        </label>
        <select
          id={`q-${question.id}`}
          value={answers[question.id] ?? ""}
          disabled={reviewing}
          onChange={(e) => setAnswer(question.id, e.target.value)}
        >
          <option value="">Select your answer</option>
          {options.map((o, i) => (
            <option key={i} value={o.key}>
              {o.key}
            </option>
          ))}
        </select>
      </div>
    );
  }

  function renderTextQuestion(question) {
    return (
      <div className="cdi-question" id={`qrow-${question.id}`} key={question.id}>
        <label htmlFor={`q-${question.id}`}>
          <span className="question-number">{question.number}.</span>
          <span>{question.prompt}</span>
        </label>
        <input
          id={`q-${question.id}`}
          type="text"
          autoComplete="off"
          readOnly={reviewing}
          value={answers[question.id] ?? ""}
          onChange={(e) => setAnswer(question.id, e.target.value)}
          placeholder="Type your answer..."
        />
      </div>
    );
  }

  function renderGroup(group) {
    const type = normType(group.question_type);
    const { instructions, summary } = splitInstructions(group);
    const qs = group.questions || [];

    let body;
    switch (type) {
      case "multiple_choice":
      case "true_false_not_given":
      case "yes_no_not_given":
        body = qs.map(renderRadioQuestion);
        break;

      case "matching_headings": {
        const headings = (qs[0]?.options || []).map(splitOption);
        body = (
          <>
            <div className="heading-list">
              <strong>List of Headings</strong>
              <ul>
                {headings.map((h, i) => (
                  <li key={i}>
                    <b>{h.key}</b>
                    <span>{h.text}</span>
                  </li>
                ))}
              </ul>
            </div>
            {qs.map((q) => renderSelectQuestion(q))}
          </>
        );
        break;
      }

      case "matching_information":
        body = qs.map((q) => renderSelectQuestion(q));
        break;

      case "sentence_completion":
        body = qs.map((q) => (
          <div className="sentence-completion-row" id={`qrow-${q.id}`} key={q.id}>
            <span className="sentence-question-number">{q.number}.</span>
            <div className="sentence-question-text">{renderSentencePrompt(q)}</div>
          </div>
        ));
        break;

      case "summary_completion":
        body = summary ? (
          renderSummary(group, summary)
        ) : (
          qs.map(renderTextQuestion)
        );
        break;

      default:
        body = qs.map(renderTextQuestion);
    }

    return (
      <section className={`cdi-question-group type-${type}`} key={group.id}>
        <h3>{group.title || group.question_type}</h3>
        {instructions && <p className="group-instructions">{instructions}</p>}
        {body}
      </section>
    );
  }

  /* ───────── early returns ───────── */
  if (loading) return <p>Test yuklanmoqda...</p>;
  if (error && !test) return <p>{error}</p>;
  if (!test) return <p>Test topilmadi.</p>;

  if (result && !reviewing) {
    return (
      <main className="res-page">
        <div className="res-card">
          <div className="res-success-icon">✓</div>

          <p className="res-eyebrow">IELTS READING</p>
          <h1>Test yakunlandi!</h1>
          <p className="res-subtitle">Ajoyib! Test natijangiz saqlandi.</p>

          <div className="res-score">
            <span>{result.score}</span>
            <span className="res-score-divider">/</span>
            <span>{result.max_score}</span>
          </div>

          <div className="res-progress-track">
            <div
              className="res-progress-fill"
              style={{
                width: `${Math.max(0, Math.min(100, Number(result.percentage) || 0))}%`,
              }}
            />
          </div>

          <div className="res-percentage">
            {result.percentage}% <span>natija</span>
          </div>

          <div className="res-saved">
            {Number(result.score) >= 1 && Number(result.score) <= 6
              ? "Ko‘proq mashq qiling, marra sizniki!"
              : Number(result.score) >= 7 && Number(result.score) <= 10
                ? "Yanada yaxshiroq harakat qiling, deyarli g‘olibsiz!"
                : Number(result.score) >= 11 && Number(result.score) <= 13
                  ? "Ajoyib, siz oldindasiz!"
                  : "Natija bazaga muvaffaqiyatli saqlandi"}
          </div>

          <div className="res-actions">
            <button className="res-review-button" onClick={() => setReviewing(true)}>
              <span>⌕</span>
              Review my answers
              <span className="res-review-arrow">→</span>
            </button>

            <button className="res-dashboard-button" onClick={() => navigate("/dashboard")}>
              ← Return to dashboard
            </button>
          </div>

          <p className="res-footer-text">
            Natijalaringizni ko‘rib chiqing va xatolaringizdan o‘rganing.
          </p>
        </div>
      </main>
    );
  }

  /* ───────── main ───────── */
  return (
    <main className={`cdi-app ${theme} ${reviewing ? "review-mode" : ""}`}>
      {!started && (
        <div className="countdown-overlay">
          {countdown === 0 ? (
            <div className="countdown-content">
              <div className="countdown-label">READY?</div>
              <div className="countdown-number">IELTS</div>
              <p>Test boshlanadi va avtomatik ravishda to'liq ekran rejimiga o'tadi!</p>
              <button type="button" className="start-test-button" onClick={handleStartTest}>
                Start Test →
              </button>
            </div>
          ) : (
            <div className="countdown-content" key={countdown}>
              <div className="countdown-label">GET READY</div>
              <div className="countdown-number">{countdown <= 3 ? countdown : "GO!"}</div>
              <p>{countdown <= 3 ? "Your test is about to begin..." : "GOOD LUCK!"}</p>
            </div>
          )}
        </div>
      )}

      <header className="cdi-header">
        <div className="cdi-brand">
          <span className="brand-mark">EC</span>
          <strong>EnglishCentercds</strong>
          <span className="test-mode">{isFull ? "Full Reading" : `Passage ${passageNumber}`}</span>
        </div>

        <div className="cdi-header-right">
          <div className={`cdi-clock ${remaining < 300 ? "urgent" : ""}`}>
            <span className="clock-label">TIME REMAINING</span>
            <strong>{formatTime(remaining)}</strong>
          </div>

          <button
            className="settings-button"
            onClick={() => setSettingsOpen((prev) => !prev)}
            aria-label="Open settings"
          >
            ⚙ <span>Settings</span>
          </button>

          {settingsOpen && (
            <div className="settings-menu">
              <h3>Display settings</h3>

              <label>Reading text size</label>
              <div className="setting-options">
                {[
                  ["small", "A− Small"],
                  ["medium", "A Medium"],
                  ["large", "A+ Large"],
                ].map(([value, label]) => (
                  <button
                    key={value}
                    className={fontSize === value ? "selected" : ""}
                    onClick={() => setFontSize(value)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <label>Appearance</label>
              <div className="setting-options">
                <button className={theme === "light" ? "selected" : ""} onClick={() => setTheme("light")}>
                  ☀ Light
                </button>
                <button className={theme === "dark" ? "selected" : ""} onClick={() => setTheme("dark")}>
                  ☾ Dark
                </button>
              </div>

              <button className="settings-close" onClick={() => setSettingsOpen(false)}>
                Close settings
              </button>
            </div>
          )}
        </div>
      </header>

      {error && <div className="cdi-error">{error}</div>}

      <div className="cdi-workspace">
        <section className="reading-pane" style={{ width: `${split}%` }}>
          {visiblePassages.map((passage) => (
            <article className="reading-content" key={passage.id}>
              
            <div className="pane-heading">
            
              <div className="passage-heading-left">
            
                {isFull && (
                  <div className="passage-tabs">
                    {passages.map((p) => (
                      <button
                        key={p.id}
                        className={
                          activePassageNumber === Number(p.number)
                            ? "passage-tab active"
                            : "passage-tab"
                        }
                        onClick={() =>
                          setActivePassageNumber(Number(p.number))
                        }
                      >
                        Passage {p.number}
                      </button>
                    ))}
                  </div>
                )}
            
                <span>READING PASSAGE {passage.number}</span>
            
              </div>
            
              <span className="pane-count">Text</span>
            
            </div>

            </article>
          ))}
        </section>

        <div
          className="pane-divider"
          role="separator"
          aria-label="Resize reading and questions panels"
          aria-orientation="vertical"
          title="Drag to resize panels"
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            event.currentTarget.dataset.startX = String(event.clientX);
            event.currentTarget.dataset.startSplit = String(split);
            event.currentTarget.dataset.parentWidth = String(
              event.currentTarget.parentElement.getBoundingClientRect().width
            );
          }}
          onPointerMove={(event) => {
            if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;

            const startX = Number(event.currentTarget.dataset.startX);
            const startSplit = Number(event.currentTarget.dataset.startSplit);
            const parentWidth = Number(event.currentTarget.dataset.parentWidth);
            if (!parentWidth) return;

            const delta = ((event.clientX - startX) / parentWidth) * 100;
            setSplit(Math.min(75, Math.max(25, startSplit + delta)));
          }}
        >
          <span>⋮</span>
        </div>

        <section className="questions-pane" style={{ width: `${100 - split}%` }}>
          <div className="questions-content">
            <div className="pane-heading">
              <span>QUESTIONS</span>
              <span className="pane-count">
                {answeredCount} / {questions.length} answered
              </span>
            </div>

            {visiblePassages.map((passage) => (
              <div key={passage.id}>
                {(passage.question_groups || []).map(renderGroup)}
              </div>
            ))}
          </div>
        </section>
      </div>

      <footer className="cdi-footer">
        <div className="question-navigation">
          <span className="navigation-label">Questions</span>

          
          <div className="question-number-list">
          
            {passages.map((passage) => {
              const passageQuestions = questions.filter(
                (q) => q.passage.id === passage.id
              );
          
              if (!passageQuestions.length) return null;
          
              return (
                <div className="question-nav-group" key={passage.id}>
          
                  {isFull && (
                    <span className="question-group-label">
                      Passage {passage.number}
                    </span>
                  )}
          
                  {passageQuestions.map((question, index) => {
                    const answered =
                      String(answers[question.id] ?? "").trim() !== "";
          
                    return (
                      <button
                        key={question.id}
                        className={`question-nav-item ${
                          answered ? "answered" : ""
                        }`}
                        onClick={() => {
                          if (isFull) {
                            setActivePassageNumber(
                              Number(question.passage.number)
                            );
                          }
          
                          setTimeout(() => {
                            scrollToQuestion(question.id);
                          }, 100);
                        }}
                        title={`Question ${question.number}`}
                      >
                        {question.number ?? index + 1}
                      </button>
                    );
                  })}
          
                </div>
              );
            })}
          
          </div>

        </div>

        <div className="footer-actions">
          <span className="footer-progress">
            {answeredCount}/{questions.length} completed
          </span>

          {reviewing ? (
            <button className="submit-test-button" onClick={() => setReviewing(false)}>
              ← Back to results
            </button>
          ) : (
            <button className="submit-test-button" onClick={submitTest} disabled={submitting}>
              {submitting ? "Submitting..." : "Submit Test"}
              <span> →</span>
            </button>
          )}
        </div>
      </footer>

      {markMenu && (
        <>
          <div
            className="mark-menu-dismiss"
            onClick={() => setMarkMenu(null)}
            onContextMenu={(event) => {
              event.preventDefault();
              setMarkMenu(null);
            }}
          />
          <div
            className="mark-context-menu"
            style={{
              left: Math.min(markMenu.x, window.innerWidth - 160),
              top: Math.min(markMenu.y, window.innerHeight - 100),
            }}
          >
            {markMenu.action === "mark" ? (
              <button onClick={addMark}>🖍 Mark</button>
            ) : (
              <button onClick={removeMark}>✕ Remove</button>
            )}
          </div>
        </>
      )}

      {showWarning && (
        <div className="warning-overlay">
          <div className={`warning-modal ${warningCount >= 2 ? "warning-danger" : ""}`}>
            <div className="warning-icon">{warningCount >= 2 ? "⛔" : "⚠️"}</div>

            <h2>{warningCount >= 2 ? "Test yakunlanmoqda!" : "Diqqat! Ogohlantirish"}</h2>

            <p>{warningMessage}</p>

            <div className="warning-counter">Ogohlantirish: {warningCount}/2</div>

            {warningCount < 2 && (
              <button className="warning-confirm" onClick={() => setShowWarning(false)}>
                Tushundim, davom etish
              </button>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
