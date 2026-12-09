import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import api from "../api";
import "./WritingTestPage.css";


// =====================================================
// FULLSCREEN HELPERS
// =====================================================

const enterFullscreen = async () => {
  try {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen();
    }
  } catch (error) {
    console.log("Fullscreen yoqilmadi:", error);
  }
};

const exitFullscreen = async () => {
  try {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
    }
  } catch (error) {
    console.log("Fullscreen'dan chiqishda xatolik:", error);
  }
};


// =====================================================
// COMPONENT
// =====================================================

export default function WritingTestPage() {
  const { testId } = useParams();
  const navigate = useNavigate();


  // =====================================================
  // TEST DATA
  // =====================================================

  const [test, setTest] = useState(null);
  const [attemptId, setAttemptId] = useState(null);

  const [answer, setAnswer] = useState("");

  const [fontSize, setFontSize] = useState(14);
  const [fontFamily, setFontFamily] = useState("Arial, sans-serif");

  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [aiChecking, setAiChecking] = useState(false);

  const [error, setError] = useState("");
  const [submitError, setSubmitError] = useState("");

  const [secondsLeft, setSecondsLeft] = useState(0);


  // =====================================================
  // START WARNING
  // =====================================================

  const [warningStep, setWarningStep] = useState(0);


  // =====================================================
  // FULLSCREEN WARNINGS
  // =====================================================

  const warningStorageKey = `writing_fullscreen_warnings_${attemptId || testId}`;

  const [fullscreenExitLogs, setFullscreenExitLogs] = useState([]);

  const [fullscreenWarnings, setFullscreenWarnings] = useState(() => {
    return Number(sessionStorage.getItem(
      `writing_fullscreen_warnings_${testId}`
    )) || 0;
  });
  
  const fullscreenWarningsRef = useRef(fullscreenWarnings);

  // =====================================================
  // RESULT
  // =====================================================

  const [submittedResult, setSubmittedResult] =
    useState(null);


  // =====================================================
  // REFS
  // =====================================================

  const timerRef = useRef(null);

  const submittedRef = useRef(false);

  const isSubmittingRef = useRef(false);

  const outsideSinceRef = useRef(null);

  const exitNumberRef = useRef(0);
  const autoSubmitAttemptedRef = useRef(false);


  // =====================================================
  // LOAD TEST
  // =====================================================

  useEffect(() => {
    let cancelled = false;

    async function loadTest() {
      setLoading(true);
      setError("");

      try {
        const response = await api.get(
          `writing/tests/${testId}/`
        );

        if (!cancelled) {
          setTest(response.data);
        }
      } catch (error) {
        if (!cancelled) {
          console.error(
            "Writing testni yuklashda xatolik:",
            error.response?.status,
            error.response?.data || error.message
          );

          setError(
            error.response?.data?.detail ||
              "Writing testni yuklab bo'lmadi."
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadTest();

    return () => {
      cancelled = true;
    };
  }, [testId]);


  // =====================================================
  // WORD COUNT
  // =====================================================

  const wordCount = useMemo(() => {
    if (!answer.trim()) {
      return 0;
    }

    return answer.trim().split(/\s+/).length;
  }, [answer]);


  // =====================================================
  // FORMAT TIME
  // =====================================================

  function formatTime(totalSeconds) {
    const safeSeconds = Math.max(
      0,
      Number(totalSeconds) || 0
    );

    const minutes = Math.floor(
      safeSeconds / 60
    );

    const seconds = safeSeconds % 60;

    return `${String(minutes).padStart(2, "0")}:${String(
      seconds
    ).padStart(2, "0")}`;
  }


  function formatSpentTime(totalSeconds) {
    const safeSeconds = Math.max(
      0,
      Number(totalSeconds) || 0
    );

    const minutes = Math.floor(
      safeSeconds / 60
    );

    const seconds = safeSeconds % 60;

    if (minutes === 0) {
      return `${seconds} sec`;
    }

    if (seconds === 0) {
      return `${minutes} min`;
    }

    return `${minutes} min ${seconds} sec`;
  }


  // =====================================================
  // START TEST
  // =====================================================

  async function startTest() {
    if (!test || starting) {
      return;
    }

    setStarting(true);
    setError("");

    try {
      const response = await api.post(
        `writing/tests/${test.id}/start/`
      );

      const data = response.data;

      setAttemptId(data.attempt_id);

      setTest(data.test || test);

      const durationSeconds =
        Number(
          data.duration_minutes ||
            test.duration_minutes ||
            20
        ) * 60;

      setSecondsLeft(durationSeconds);
      autoSubmitAttemptedRef.current = false;

      // Fullscreen
      await enterFullscreen();

    } catch (error) {
      console.error(
        "Writing testni boshlashda xatolik:",
        error.response?.status,
        error.response?.data || error.message
      );

      setError(
        error.response?.data?.detail ||
          "Writing testni boshlashda xatolik yuz berdi."
      );
    } finally {
      setStarting(false);
    }
  }


  // =====================================================
  // START WARNING
  // =====================================================

  const warningMessages = [
    {
      title: "Diqqat!",
      text:
        "Writing test boshlanishidan oldin fullscreen rejimga o'tishingiz kerak.",
    },
    {
      title: "Muhim!",
      text:
        "Test davomida fullscreen rejimidan chiqmasdan ishlashga harakat qiling.",
    },
    {
      title: "Oxirgi ogohlantirish",
      text:
        "Keyingi tugmani bosganingizdan so'ng Writing test boshlanadi.",
    },
  ];


  function handleWarningNext() {
    if (
      warningStep <
      warningMessages.length - 1
    ) {
      setWarningStep((prev) => prev + 1);
      return;
    }

    startTest();
  }


  // =====================================================
  // SUBMIT WRITING
  // =====================================================

  function finishFullscreenExitLog() {
    if (outsideSinceRef.current === null) {
      return;
    }

    const duration = Math.max(
      0,
      Math.round(
        (Date.now() - outsideSinceRef.current) / 1000
      )
    );

    const currentId = exitNumberRef.current;

    setFullscreenExitLogs((prev) =>
      prev.map((item) =>
        item.id === currentId
          ? {
              ...item,
              seconds: duration,
              finished: true,
            }
          : item
      )
    );

    outsideSinceRef.current = null;
  }
  async function submitWriting(autoSubmit = false) {
    if (
      !attemptId ||
      submitting ||
      isSubmittingRef.current ||
      submittedRef.current
    ) {
      return;
    }

    // Minimal 140 ta so'z talabi
    // Minimal 140 ta so'z talabi
    if (wordCount < 140) {
      setSubmitError(
        `Javobingiz ${wordCount} ta so'zdan iborat. AI tekshiruvi uchun kamida 140 ta so'z yozish kerak!`
      );
    
      if (autoSubmit) {
        setError(
          "Vaqt tugadi, ammo javobingiz 140 ta so'zga yetmagani sababli AI tekshiruviga yuborilmadi."
        );
      }
    
      return;
    }

    // Loglarni API yuborishdan OLDIN tayyorlaymiz
    const logsToSend = fullscreenExitLogs.map((item) => ({
      ...item,
    }));

    // Agar hozir fullscreen tashqarisida bo'lsa,
    // oxirgi chiqish vaqtini ham hisoblaymiz
    if (outsideSinceRef.current !== null) {
      const duration = Math.max(
        0,
        Math.round(
          (Date.now() - outsideSinceRef.current) / 1000
        )
      );

      const currentId = exitNumberRef.current;

      const existingIndex = logsToSend.findIndex(
        (item) => item.id === currentId
      );

      if (existingIndex !== -1) {
        logsToSend[existingIndex] = {
          ...logsToSend[existingIndex],
          seconds: duration,
          finished: true,
        };
      }
    }

    isSubmittingRef.current = true;
    submittedRef.current = true;
    setAiChecking(true);

    setSubmitting(true);
    setSubmitError("");
    setError("");

    try {
      const response = await api.post(
        `writing/attempts/${attemptId}/submit/`,
        {
          answer: answer.trim(),
          fullscreen_exit_logs: logsToSend,
        }
      );

      outsideSinceRef.current = null;

      if (timerRef.current) {
        clearInterval(timerRef.current);
      }

      await exitFullscreen();
      setAiChecking(false);

      setSubmittedResult({
        ...response.data,
        submitted_automatically:
          autoSubmit ||
          response.data.submitted_automatically ||
          false,
      });

    } catch (error) {
      console.error(
        "Writing submit error:",
        error.response?.status,
        error.response?.data || error.message
      );

      isSubmittingRef.current = false;
      setAiChecking(false);
      submittedRef.current = false;

      setSubmitting(false);

      if (autoSubmit) {
        setError(
          error.response?.data?.detail ||
            "Testni avtomatik topshirishda xatolik yuz berdi."
        );
      } else {
        setSubmitError(
          error.response?.data?.detail ||
            "Writing testni topshirishda xatolik yuz berdi."
        );
      }
    }
  }


  // =====================================================
  // TIMER
  // =====================================================

  useEffect(() => {
    if (
      !attemptId ||
      submittedRef.current ||
      secondsLeft <= 0
    ) {
      return;
    }

    timerRef.current = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          if (timerRef.current) {
            clearInterval(timerRef.current);
          }

          return 0;
        }

        return prev - 1;
      });
    }, 1000);

    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
      }
    };
  }, [attemptId]);


  // =====================================================
  // TIMER AUTO SUBMIT
  // =====================================================

  useEffect(() => {
    if (
      attemptId &&
      secondsLeft === 0 &&
      !submittedRef.current &&
      !submitting &&
      !autoSubmitAttemptedRef.current
    ) {
      autoSubmitAttemptedRef.current = true;
    
      if (wordCount >= 140) {
        submitWriting(true);
      } else {
        setError(
          `Vaqt tugadi! Javobingiz ${wordCount} ta so'z. Kamida 140 ta so'z talab qilinganligi sababli AI tekshiruvi amalga oshirilmadi.`
        );
      }
    }
  }, [secondsLeft, attemptId, submitting]);


  // =====================================================
  // FULLSCREEN MONITOR
  // =====================================================

 useEffect(() => {
  if (!attemptId || submittedResult) {
    return;
  }

  function handleFullscreenChange() {
      if (
        submittedRef.current ||
        isSubmittingRef.current
      ) {
        return;
      }

      // Fullscreen'ga qaytganida
      if (document.fullscreenElement) {
        finishFullscreenExitLog();
        return;
      }

      // Bir chiqishni ikki marta hisoblamaslik
      if (outsideSinceRef.current !== null) {
        return;
      }

      const nextCount = fullscreenWarningsRef.current + 1;

      fullscreenWarningsRef.current = nextCount;
      exitNumberRef.current = nextCount;
      
      sessionStorage.setItem(
        `writing_fullscreen_warnings_${testId}`,
        String(nextCount)
      );
      
      outsideSinceRef.current = Date.now();

      setFullscreenWarnings(nextCount);
      setFullscreenExitLogs((prev) => [
        ...prev,
        {
          id: nextCount,
          seconds: 0,
          finished: false,
          time: new Date().toLocaleTimeString(),
        },
      ]);
    }

    document.addEventListener(
      "fullscreenchange",
      handleFullscreenChange
    );

    return () => {
      document.removeEventListener(
        "fullscreenchange",
        handleFullscreenChange
      );
    };
  }, [attemptId, submittedResult]);


  // =====================================================
  // FULLSCREEN WARNING
  // =====================================================



  // =====================================================
  // CLEANUP
  // =====================================================

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
      }
    };
  }, []);


  // =====================================================
  // RETURN DASHBOARD
  // =====================================================

  async function returnToDashboard() {
    await exitFullscreen();

    navigate("/dashboard");
  }


  // =====================================================
  // LOADING
  // =====================================================

  if (loading) {
    return (
      <div className="writing-loading">
        <div className="writing-loading-box">

          <div className="writing-spinner"></div>

          <p>
            Writing test yuklanmoqda...
          </p>

        </div>
      </div>
    );
  }


  // =====================================================
  // ERROR
  // =====================================================

  if (error && !test) {
    return (
      <div className="writing-loading">

        <div className="writing-error-box">

          <div className="writing-result-icon error">
            !
          </div>

          <h2>
            Xatolik
          </h2>

          <p>
            {error}
          </p>

          <button
            onClick={returnToDashboard}
            className="writing-dashboard-btn"
          >
            ← Return to Dashboard
          </button>

        </div>

      </div>
    );
  }


  // =====================================================
  // SUCCESS PAGE
  // =====================================================

  if (submittedResult) {
    const spentSeconds =
      Number(
        submittedResult.spent_seconds
      ) || 0;

    return (
      <div className="writing-result-page">

        <div className="writing-result-card">

          <div className="writing-result-icon success">
            ✓
          </div>

          <h1>
            Testni muvaffaqiyatli topshirdingiz!
          </h1>

          <p className="writing-result-main-text">
            Writing testingiz muvaffaqiyatli saqlandi.
            Natijangizni va ketkazgan vaqtingizni
            guruhda ko'rishingiz mumkin.
          </p>


          {/* RESULT STATS */}

          <div className="writing-result-stats">

            <div className="writing-result-stat">

              <span>
                Test
              </span>

              <strong>
                {submittedResult.test_title ||
                  test?.title ||
                  "Writing"}
              </strong>

            </div>


            <div className="writing-result-stat">

              <span>
                Ketkazilgan vaqt
              </span>

              <strong>
                {formatSpentTime(
                  spentSeconds
                )}
              </strong>

            </div>


            <div className="writing-result-stat">

              <span>
                Task turi
              </span>

              <strong>
                {submittedResult.test_type ===
                "map"
                  ? "Map"
                  : submittedResult.test_type ===
                    "graph"
                  ? "Graph"
                  : submittedResult.test_type ===
                    "process"
                  ? "Process"
                  : "Writing Task 1"}
              </strong>

            </div>

          </div>


          {/* AUTO SUBMIT MESSAGE */}

          {submittedResult.submitted_automatically && (
            <div className="writing-auto-message">
              ⏱ Vaqt tugagani sababli test avtomatik yuborildi.
            </div>
          )}


          {/* TELEGRAM */}

          <p className="writing-result-group-note">
            📢 Batafsil natijani Telegram guruhida
            ko'rishingiz mumkin.
          </p>


          {/* DASHBOARD */}

          <button
            className="writing-dashboard-btn"
            onClick={returnToDashboard}
          >
            Return to Dashboard →
          </button>

        </div>

      </div>
    );
  }


  // =====================================================
  // START WARNING PAGE
  // =====================================================

  if (test && !attemptId) {
    const warning =
      warningMessages[warningStep];

    return (
      <div className="writing-warning-page">

        <div className="writing-warning-card">

          <div className="writing-warning-icon">
            ✍️
          </div>


          {/* PROGRESS */}

          <div className="writing-warning-progress">

            {warningMessages.map(
              (_, index) => (
                <span
                  key={index}
                  className={
                    warningStep >= index
                      ? "active"
                      : ""
                  }
                />
              )
            )}

          </div>


          <h1>
            {warning.title}
          </h1>

          <p>
            {warning.text}
          </p>


          {/* TEST INFO */}

          <div className="writing-test-info">

            <div>

              <span>
                Test
              </span>

              <strong>
                {test.title}
              </strong>

            </div>


            <div>

              <span>
                Task
              </span>

              <strong>
                {test.test_type ===
                "map"
                  ? "Map"
                  : test.test_type ===
                    "graph"
                  ? "Graph"
                  : "Process"}
              </strong>

            </div>


            <div>

              <span>
                Time
              </span>

              <strong>
                {test.duration_minutes}
                {" "}
                minutes
              </strong>

            </div>

          </div>


          {/* ERROR */}

          {error && (
            <div className="writing-inline-error">
              {error}
            </div>
          )}


          {/* NEXT */}

          <button
            className="writing-start-btn"
            onClick={handleWarningNext}
            disabled={starting}
          >
            {starting
              ? "Starting..."
              : warningStep ===
                warningMessages.length - 1
              ? "Start Writing Test →"
              : "Continue →"}
          </button>


          {/* CANCEL */}

          <button
            className="writing-cancel-btn"
            onClick={returnToDashboard}
          >
            Cancel
          </button>

        </div>

      </div>
    );
  }


  // =====================================================
  // TEST DATA
  // =====================================================

  const taskType =
    test.test_type === "map"
      ? "Map"
      : test.test_type === "graph"
      ? "Graph"
      : "Process";


  const timerDanger =
    secondsLeft <= 60;


  const timerWarning =
    secondsLeft <= 300;


  // =====================================================
  // TEST PAGE
  // =====================================================

  return (
    <div className="writing-test-page">
      {aiChecking && (
        <div className="ai-checking-overlay">
          <div className="ai-checking-card">

            <div className="ai-animation">
              <div className="ai-orbit ai-orbit-1"></div>
              <div className="ai-orbit ai-orbit-2"></div>

              <div className="ai-core">
                <div className="ai-core-inner">
                  AI
                </div>
              </div>
            </div>

            <div className="ai-checking-content">

              <h2>
                Testingiz sun’iy intellekt tomonidan
                ko‘rib chiqilmoqda
              </h2>

              <p className="ai-checking-main">
                Iltimos, kutib turing...
              </p>

              <div className="ai-progress">
                <div className="ai-progress-bar"></div>
              </div>

              <div className="ai-time">
                <span>⏱</span>
                Taxminiy vaqt: <strong>2–2.5 daqiqa</strong>
              </div>

              <div className="ai-fullscreen-warning">
                <span>🔒</span>

                <div>
                  <strong>Fullscreen rejimidan chiqmang</strong>

                  <p>
                    AI tekshiruv tugaguncha sahifani yopmang
                    yoki fullscreen rejimidan chiqmang.
                  </p>
                </div>
              </div>

            </div>

          </div>
        </div>
      )}


      {/* =================================================
          HEADER
      ================================================= */}

      <header className="writing-test-header">

        <div className="writing-header-left">

          <div className="writing-brand">
            ✍️ Writing
          </div>


          <div className="writing-header-divider"></div>


          <div className="writing-test-title">

            <h2>
              {test.title}
            </h2>

            <span>
              IELTS Writing Task 1 · {taskType}
            </span>

          </div>

        </div>


        {/* TIMER */}

        <div className="writing-header-right">

          <div
            className={`writing-timer ${
              timerDanger
                ? "danger"
                : timerWarning
                ? "warning"
                : ""
            }`}
          >

            <span>
              ◷
            </span>

            <div>

              <small>
                Time remaining
              </small>

              <strong>
                {formatTime(
                  secondsLeft
                )}
              </strong>

            </div>

          </div>

        </div>

      </header>



      {/* =================================================
          MAIN
      ================================================= */}

      <main className="writing-workspace">


        {/* =================================================
            LEFT — QUESTION + IMAGE
        ================================================= */}

        <section className="writing-task-panel">

          <div className="writing-panel-header">

            <div>

              <span className="writing-task-badge">
                TASK 1
              </span>

              <span className="writing-task-badge secondary">
                {taskType}
              </span>

            </div>


            <span className="writing-minutes">
              {test.duration_minutes}
              {" "}
              min
            </span>

          </div>


          {/* QUESTION */}

          <div className="writing-question">
            {test.question}
          </div>


          {/* IMAGE */}

          {test.image_url && (
            <div className="writing-image-box">

              <img
                src={test.image_url}
                alt="Writing Task 1"
              />

            </div>
          )}

        </section>



        {/* =================================================
            RIGHT — ANSWER
        ================================================= */}

        <section className="writing-answer-panel">

          <div className="writing-answer-top">
            <div className="writing-answer-heading">
              <div>
                <h3>Your answer</h3>
                <p>Write your response below.</p>
              </div>

              {/* TEXT SETTINGS */}
              <div className="writing-text-settings">

                {/* FONT FAMILY */}
                <div className="writing-setting">
                  <label>Font</label>

                  <select
                    value={fontFamily}
                    onChange={(event) =>
                      setFontFamily(event.target.value)
                    }
                    disabled={submitting}
                  >
                    <option value="Arial, sans-serif">
                      Arial
                    </option>

                    <option value="Inter, sans-serif">
                      Inter
                    </option>

                    <option value="Georgia, serif">
                      Georgia
                    </option>

                    <option value='"Times New Roman", serif'>
                      Times New Roman
                    </option>

                    <option value="Verdana, sans-serif">
                      Verdana
                    </option>

                    <option value='"JetBrains Mono", monospace'>
                      JetBrains Mono
                    </option>
                  </select>
                </div>

                {/* FONT SIZE */}
                <div className="writing-setting">
                  <label>Size</label>

                  <select
                    value={fontSize}
                    onChange={(event) =>
                      setFontSize(Number(event.target.value))
                    }
                    disabled={submitting}
                  >
                    <option value={9}>9px</option>
                    <option value={11}>11px</option>
                    <option value={13}>13px</option>
                    <option value={15}>15px</option>
                    <option value={17}>17px</option>
                    <option value={19}>19px</option>
                    <option value={21}>21px</option>
                    <option value={23}>23px</option>
                    <option value={24}>24px</option>
                  </select>
                </div>

              </div>
            </div>

            {/* WORD COUNT */}
            <div className="writing-word-count">
              <strong>{wordCount}</strong>
              <span>words</span>
            </div>
          </div>


          {/* TEXTAREA */}

          <textarea
            value={answer}
            onChange={(event) => {
              setAnswer(event.target.value);
              setSubmitError("");
            }}
            onPaste={(event) => {
              event.preventDefault();
              setSubmitError("Paste qilish taqiqlangan! Iltimos vijdonan qiling!");
            }}
            onDrop={(event) => {
              event.preventDefault();
              setSubmitError("Tashqaridan matn olib kirish taqiqlangan!");
            }}
            onContextMenu={(event) => {
              event.preventDefault();
            }}
            placeholder="Write your answer here..."
            disabled={submitting || secondsLeft <= 0}
            spellCheck={false}
            style={{
              fontSize: `${fontSize}px`,
              fontFamily: fontFamily,
            }}
          />


          {/* BOTTOM */}

          <div className="writing-answer-bottom">

            <span>
              Recommended: at least 150 words
            </span>

            <span>
              {wordCount} words
            </span>

          </div>


          {/* SUBMIT ERROR */}

          {submitError && (
            <div className="writing-submit-error">
              {submitError}
            </div>
          )}


          {/* SUBMIT */}

          <div className="writing-submit-area">

            <button
              className="writing-submit-btn"
              onClick={() =>
                submitWriting(false)
              }
              disabled={
                submitting ||
                !answer.trim()
              }
            >
              {submitting
                ? "Submitting..."
                : "Submit Writing →"}
            </button>

          </div>

        </section>

      </main>


      {/* =================================================
          FULLSCREEN WARNING MODAL
      ================================================= */}


    </div>
  );
}
