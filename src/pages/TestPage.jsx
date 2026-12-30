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
  const [theme, setTheme] = useState("light");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [started, setStarted] = useState(false);
  const [markedWords, setMarkedWords] = useState([]);
  const [markMenu, setMarkMenu] = useState(null);

  const [warningCount, setWarningCount] = useState(0);
  const [warningMessage, setWarningMessage] = useState("");
  const [showWarning, setShowWarning] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [reviewData, setReviewData] = useState(null);
  const [loadingReview, setLoadingReview] = useState(false);
  const [activePassageNumber, setActivePassageNumber] = useState(
    Number(passageNumber) || 1
  );

  const awayRef = useRef(false);
  const warningCountRef = useRef(0);
  const submitTestRef = useRef(null);

  // Review paytida backenddan kelgan maxsus passage ma'lumotlaridan foydalanamiz.
  const passages = reviewing && reviewData?.passages
    ? reviewData.passages
    : test?.passages || [];

  const visiblePassages = isFull
    ? passages.filter((p) => Number(p.number) === activePassageNumber)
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

  function getQuestionResult(questionId) {
    return reviewData?.results?.[String(questionId)] || null;
  }

  function normalizeReviewAnswer(value) {
    return String(value ?? "").trim().toLocaleLowerCase().replace(/\s+/g, " ");
  }

  function formatCorrectAnswer(value) {
    if (Array.isArray(value)) return value.map((item) => String(item)).join(" / ");
    if (value === null || value === undefined || value === "") return "—";
    return String(value);
  }

  function isCorrectOption(question, optionKey) {
    const correct = Array.isArray(question.correct_answer)
      ? question.correct_answer
      : [question.correct_answer];
    return correct.some(
      (item) => normalizeReviewAnswer(item) === normalizeReviewAnswer(optionKey)
    );
  }

  function renderReviewInfo(question) {
    if (!reviewing) return null;
    const questionResult = getQuestionResult(question.id);
    if (!questionResult) return null;

    const hasEvidence = Boolean(String(question.answer_location?.text || "").trim());

    return (
      <div className="rd-review-info">
        <span className={`rd-review-status ${questionResult.correct ? "is-correct" : "is-wrong"}`}>
          {questionResult.correct ? "✓ Correct" : "✕ Incorrect"}
        </span>
        {!questionResult.correct && (
          <span className="rd-review-correct-answer">
            Correct answer: <strong>{formatCorrectAnswer(question.correct_answer)}</strong>
          </span>
        )}
        {hasEvidence ? (
          <button
            type="button"
            className="rd-evidence-button"
            onClick={() => scrollToEvidence(question)}
          >
            Find answer in passage ↗
          </button>
        ) : (
          <span className="rd-evidence-missing">Evidence has not been added yet.</span>
        )}
      </div>
    );
  }

  function renderInlineReviewInfo(question) {
    if (!reviewing) return null;
    const questionResult = getQuestionResult(question.id);
    if (!questionResult) return null;

    return (
      <span className={`rd-inline-review ${questionResult.correct ? "is-correct" : "is-wrong"}`}>
        {questionResult.correct
          ? "✓ Correct"
          : `✕ Correct answer: ${formatCorrectAnswer(question.correct_answer)}`}
      </span>
    );
  }

  function scrollToEvidence(question) {
    if (isFull) {
      setActivePassageNumber(Number(question.passage.number));
    }

    window.setTimeout(() => {
      const evidenceElement = document.getElementById(`rd-evidence-${question.id}`);
      const passageElement = document.getElementById(`rd-passage-${question.passage.id}`);
      const target = evidenceElement || passageElement;

      target?.scrollIntoView({ behavior: "smooth", block: "center" });
      if (!evidenceElement) {
        setError("Evidence matni passage ichidan topilmadi. Admin paneldagi answer_location.text qiymatini tekshiring.");
      } else {
        setError("");
      }
    }, 150);
  }

  async function openReview() {
    if (!result?.attempt_id || loadingReview) {
      if (!result?.attempt_id) setError("Attempt ID topilmadi. Review ma'lumotlarini yuklab bo'lmadi.");
      return;
    }

    setLoadingReview(true);
    setError("");

    try {
      const response = await api.get(`reading/attempts/${result.attempt_id}/review/`);
      const data = response.data;
      setReviewData(data);
      setAnswers(data.answers || {});
      setActivePassageNumber(Number(data.passages?.[0]?.number) || Number(passageNumber) || 1);
      setReviewing(true);
    } catch (err) {
      setError(
        err.response?.data?.detail ||
        "Review ma'lumotlarini yuklashda xatolik yuz berdi. Backend endpoint va URL ni tekshiring."
      );
    } finally {
      setLoadingReview(false);
    }
  }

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

    const markedElement = event.target.closest?.(".rd-mark");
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
    if (reviewing) {
      const passage = passages.find((item) => Number(item.id) === Number(passageId));
      const blocks = passage ? parsePassageContent(passage.content) : [];
      const currentBlock = blocks[blockIndex];

      const evidenceRanges = questions
        .filter((question) => Number(question.passage.id) === Number(passageId))
        .map((question) => {
          const location = question.answer_location || {};
          const targetText = String(location.text || "").trim();
          if (!targetText || currentBlock?.type !== "paragraph") return null;

          const expectedParagraph = String(location.paragraph || "").trim().toUpperCase();
          if (
            expectedParagraph &&
            currentBlock.label &&
            /^[A-Z]$/.test(expectedParagraph) &&
            expectedParagraph !== currentBlock.label
          ) {
            return null;
          }

          const start = text.toLocaleLowerCase().indexOf(targetText.toLocaleLowerCase());
          if (start < 0) return null;

          return {
            start,
            end: start + targetText.length,
            questionId: question.id,
            questionNumber: question.number,
          };
        })
        .filter(Boolean)
        .sort((a, b) => a.start - b.start || a.questionNumber - b.questionNumber);

            if (!evidenceRanges.length) return text;

      // Matnni barcha dalil chegaralari bo'yicha bo'laklarga ajratamiz
      const points = [
        ...new Set([0, text.length, ...evidenceRanges.flatMap((r) => [r.start, r.end])]),
      ].sort((a, b) => a - b);

      return points.slice(0, -1).map((start, i) => {
        const end = points[i + 1];
        const piece = text.slice(start, end);
        const covered = evidenceRanges.some((r) => r.start <= start && r.end >= end);
        if (!covered) return piece;

        const startingHere = evidenceRanges.filter((r) => r.start === start);

        return (
          <React.Fragment key={start}>
            {startingHere.map((r) => (
              <button
                type="button"
                key={r.questionId}
                id={`rd-evidence-${r.questionId}`}
                className="rd-evidence-badge"
                title={`Go to question ${r.questionNumber}`}
                onClick={() => scrollToQuestion(r.questionId)}
              >
                {r.questionNumber}
              </button>
            ))}
            <mark className="rd-evidence-highlight">{piece}</mark>
          </React.Fragment>
        );
      });
    }

    const marks = markedWords
      .filter((m) => m.passageId === passageId && m.block === blockIndex)
      .sort((a, b) => a.start - b.start);

    const parts = [];
    let cursor = 0;

    marks.forEach((mark) => {
      if (mark.start < cursor || mark.end > text.length) return;
      parts.push(text.slice(cursor, mark.start));
      parts.push(
        <mark key={mark.id} className="rd-mark" data-mark-id={mark.id}>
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
        <h4 className="rd-subheading" key={i}>
          {b.text}
        </h4>
      ) : (
        <p className="rd-para" key={i}>
          {b.label && <span className="rd-para-label">{b.label}</span>}
          <span className="rd-para-text" data-block={i}>
            {renderBlockText(passage.id, i, b.text)}
          </span>
        </p>
      )
    );
  }

  /* ───────── question render ───────── */
  function renderInlineInput(question, extraClass = "") {
    return (
      <>
        <input
          id={`q-${question.id}`}
          className={`rd-sentence-input ${extraClass}`}
          type="text"
          value={answers[question.id] ?? ""}
          readOnly={reviewing}
          disabled={reviewing}
          autoComplete="off"
          aria-label={`Question ${question.number} answer`}
          placeholder={String(question.number)}
          onChange={(e) => setAnswer(question.id, e.target.value)}
        />
        {renderInlineReviewInfo(question)}
      </>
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
      <div className="rd-summary-box">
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
      <div className="rd-question" id={`qrow-${question.id}`} key={question.id}>
        <div className="rd-question-prompt">
          <span className="rd-qnum">{question.number}.</span>
          <span>{question.prompt}</span>
        </div>
        <div className="rd-radio-list">
          {(question.options || []).map((option, i) => {
            const { key, text } = splitOption(option);
            const showKey = key !== text;
            return (
              <label
                className={`rd-radio-option ${current === key ? "rd-checked" : ""} ${
                  reviewing && isCorrectOption(question, key) ? "rd-review-correct-option" : ""
                } ${
                  reviewing && current === key && !isCorrectOption(question, key)
                    ? "rd-review-wrong-option"
                    : ""
                }`}
                key={i}
              >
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
        {renderReviewInfo(question)}
      </div>
    );
  }

  function renderSelectQuestion(question, labelText) {
    const options = (question.options || []).map(splitOption);
    return (
      <div className="rd-question" id={`qrow-${question.id}`} key={question.id}>
        <label htmlFor={`q-${question.id}`}>
          <span className="rd-qnum">{question.number}.</span>
          <span>{labelText ?? question.prompt}</span>
        </label>
        <select
          id={`q-${question.id}`}
          className={reviewing ? "rd-review-select" : ""}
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
        {renderReviewInfo(question)}
      </div>
    );
  }

  function renderTextQuestion(question) {
    return (
      <div className="rd-question" id={`qrow-${question.id}`} key={question.id}>
        <label htmlFor={`q-${question.id}`}>
          <span className="rd-qnum">{question.number}.</span>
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
        {renderReviewInfo(question)}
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
            <div className="rd-heading-list">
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
          <div className="rd-sentence-row" id={`qrow-${q.id}`} key={q.id}>
            <span className="rd-sentence-num">{q.number}.</span>
            <div className="rd-sentence-text">{renderSentencePrompt(q)}</div>
          </div>
        ));
        break;

      case "summary_completion":
        body = summary ? renderSummary(group, summary) : qs.map(renderTextQuestion);
        break;

      default:
        body = qs.map(renderTextQuestion);
    }

    return (
      <section className={`rd-qgroup rd-type-${type}`} key={group.id}>
        <h3>{group.title || group.question_type}</h3>
        {instructions && <p className="rd-instructions">{instructions}</p>}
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
      <main className="rd-res-page">
        <div className="rd-res-card">
          <div className="rd-res-icon">✓</div>

          <p className="rd-res-eyebrow">IELTS READING</p>
          <h1>Test yakunlandi!</h1>
          <p className="rd-res-subtitle">Ajoyib! Test natijangiz saqlandi.</p>

          <div className="rd-res-score">
            <span>{result.score}</span>
            <span className="rd-res-divider">/</span>
            <span>{result.max_score}</span>
          </div>

          <div className="rd-res-track">
            <div
              className="rd-res-fill"
              style={{
                width: `${Math.max(0, Math.min(100, Number(result.percentage) || 0))}%`,
              }}
            />
          </div>

          <div className="rd-res-percentage">
            {result.percentage}% <span>natija</span>
          </div>

          <div className="rd-res-note">
            {Number(result.score) >= 1 && Number(result.score) <= 6
              ? "Ko‘proq mashq qiling, marra sizniki!"
              : Number(result.score) >= 7 && Number(result.score) <= 10
                ? "Yanada yaxshiroq harakat qiling, deyarli g‘olibsiz!"
                : Number(result.score) >= 11 && Number(result.score) <= 13
                  ? "Ajoyib, siz oldindasiz!"
                  : "Natija bazaga muvaffaqiyatli saqlandi"}
          </div>

          {error && <div className="rd-error rd-res-error">{error}</div>}

          <div className="rd-res-actions">
            <button
              className="rd-res-review-btn"
              onClick={openReview}
              disabled={loadingReview}
            >
              <span>⌕</span>
              {loadingReview ? "Loading review..." : "Review my answers"}
              <span className="rd-res-arrow">→</span>
            </button>

            <button className="rd-res-dashboard-btn" onClick={() => navigate("/dashboard")}>
              ← Return to dashboard
            </button>
          </div>

          <p className="rd-res-footer">
            Natijalaringizni ko‘rib chiqing va xatolaringizdan o‘rganing.
          </p>
        </div>
      </main>
    );
  }

  /* ───────── main ───────── */
  return (
    <main className={`rd-app rd-${theme} ${reviewing ? "rd-review" : ""}`}>
      {!started && (
        <div className="rd-countdown-overlay">
          {countdown === 0 ? (
            <div className="rd-countdown-content">
              <div className="rd-countdown-label">READY?</div>
              <div className="rd-countdown-number">IELTS</div>
              <p>Test boshlanadi va avtomatik ravishda to'liq ekran rejimiga o'tadi!</p>
              <button type="button" className="rd-start-btn" onClick={handleStartTest}>
                Start Test →
              </button>
            </div>
          ) : (
            <div className="rd-countdown-content" key={countdown}>
              <div className="rd-countdown-label">GET READY</div>
              <div className="rd-countdown-number">{countdown <= 3 ? countdown : "GO!"}</div>
              <p>{countdown <= 3 ? "Your test is about to begin..." : "GOOD LUCK!"}</p>
            </div>
          )}
        </div>
      )}

      <header className="rd-header">
        <div className="rd-brand">
          <span className="rd-brand-mark">EC</span>
          <strong>EnglishCentercds</strong>
          <span className="rd-mode-badge">
            {isFull ? "Full Reading" : `Passage ${passageNumber}`}
          </span>
        </div>

        <div className="rd-header-right">
          <div className={`rd-clock ${remaining < 300 ? "rd-urgent" : ""}`}>
            <span className="rd-clock-label">{reviewing ? "REVIEW MODE" : "TIME REMAINING"}</span>
            <strong>{reviewing ? "—" : formatTime(remaining)}</strong>
          </div>

          <button
            className="rd-settings-btn"
            onClick={() => setSettingsOpen((prev) => !prev)}
            aria-label="Open settings"
          >
            ⚙ <span>Settings</span>
          </button>

          {settingsOpen && (
            <div className="rd-settings-menu">
              <h3>Display settings</h3>

              <label>Reading text size</label>
              <div className="rd-setting-options">
                {[
                  ["small", "A− Small"],
                  ["medium", "A Medium"],
                  ["large", "A+ Large"],
                ].map(([value, label]) => (
                  <button
                    key={value}
                    className={fontSize === value ? "rd-selected" : ""}
                    onClick={() => setFontSize(value)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <label>Appearance</label>
              <div className="rd-setting-options">
                <button
                  className={theme === "light" ? "rd-selected" : ""}
                  onClick={() => setTheme("light")}
                >
                  ☀ Light
                </button>
                <button
                  className={theme === "dark" ? "rd-selected" : ""}
                  onClick={() => setTheme("dark")}
                >
                  ☾ Dark
                </button>
              </div>

              <button className="rd-settings-close" onClick={() => setSettingsOpen(false)}>
                Close settings
              </button>
            </div>
          )}
        </div>
      </header>

      {error && <div className="rd-error">{error}</div>}

      <div className="rd-workspace">
        <section className="rd-reading-pane" style={{ width: `${split}%` }}>
          {visiblePassages.map((passage) => (
            <article className="rd-reading-content" id={`rd-passage-${passage.id}`} key={passage.id}>
              <div className="rd-pane-heading">
                <div className="rd-pane-left">
                  {isFull && (
                    <div className="rd-ptabs">
                      {passages.map((p) => (
                        <button
                          key={p.id}
                          className={
                            activePassageNumber === Number(p.number)
                              ? "rd-ptab rd-active"
                              : "rd-ptab"
                          }
                          onClick={() => setActivePassageNumber(Number(p.number))}
                        >
                          Passage {p.number}
                        </button>
                      ))}
                    </div>
                  )}

                  <span>READING PASSAGE {passage.number}</span>
                </div>

                <span className="rd-pane-count">Text</span>
              </div>

              <h2>{passage.title}</h2>

              <div
                className={`rd-reading-text rd-font-${fontSize}`}
                onContextMenu={(event) => {
                  if (!reviewing) handlePassageContextMenu(event, passage);
                }}
              >
                {renderPassage(passage)}
              </div>
            </article>
          ))}
        </section>

        <div
          className="rd-divider"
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

        <section className="rd-questions-pane" style={{ width: `${100 - split}%` }}>
          <div className="rd-questions-content">
            <div className="rd-pane-heading">
              <span>QUESTIONS</span>
              <span className="rd-pane-count">
                {answeredCount} / {questions.length} answered
              </span>
            </div>

            {visiblePassages.map((passage) => (
              <div key={passage.id}>{(passage.question_groups || []).map(renderGroup)}</div>
            ))}
          </div>
        </section>
      </div>

      <footer className="rd-footer">
        <div className="rd-qnav">
          <span className="rd-qnav-label">Questions</span>

          <div className="rd-qnav-list">
            {passages.map((passage) => {
              const passageQuestions = questions.filter((q) => q.passage.id === passage.id);
              if (!passageQuestions.length) return null;

              return (
                <div className="rd-qnav-group" key={passage.id}>
                  {isFull && (
                    <span className="rd-qnav-group-label">Passage {passage.number}</span>
                  )}

                  {passageQuestions.map((question, index) => {
                    const answered = String(answers[question.id] ?? "").trim() !== "";

                    return (
                      <button
                        key={question.id}
                        className={`rd-qnav-item ${answered ? "rd-answered" : ""}`}
                        onClick={() => {
                          if (isFull) {
                            setActivePassageNumber(Number(question.passage.number));
                          }
                          setTimeout(() => scrollToQuestion(question.id), 100);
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

        <div className="rd-footer-actions">
          <span className="rd-footer-progress">
            {answeredCount}/{questions.length} completed
          </span>

          {reviewing ? (
            <button className="rd-submit-btn" onClick={() => setReviewing(false)}>
              ← Back to results
            </button>
          ) : (
            <button className="rd-submit-btn" onClick={submitTest} disabled={submitting}>
              {submitting ? "Submitting..." : "Submit Test"}
              <span> →</span>
            </button>
          )}
        </div>
      </footer>

      {markMenu && !reviewing && (
        <>
          <div
            className="rd-mark-dismiss"
            onClick={() => setMarkMenu(null)}
            onContextMenu={(event) => {
              event.preventDefault();
              setMarkMenu(null);
            }}
          />
          <div
            className="rd-mark-menu"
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

      {showWarning && !reviewing && (
        <div className="rd-warning-overlay">
          <div className={`rd-warning-modal ${warningCount >= 2 ? "rd-warning-danger" : ""}`}>
            <div className="rd-warning-icon">{warningCount >= 2 ? "⛔" : "⚠️"}</div>

            <h2>{warningCount >= 2 ? "Test yakunlanmoqda!" : "Diqqat! Ogohlantirish"}</h2>

            <p>{warningMessage}</p>

            <div className="rd-warning-counter">Ogohlantirish: {warningCount}/2</div>

            {warningCount < 2 && (
              <button className="rd-warning-confirm" onClick={() => setShowWarning(false)}>
                Tushundim, davom etish
              </button>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
