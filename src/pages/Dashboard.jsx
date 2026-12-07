import { useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { clearAuth } from "../auth";
import api from "../api";
import "./Dashboard.css";

const readingCategories = [
  { value: "", label: "-" },
  { value: "full", label: "Full Test" },
  { value: "passage-1", label: "Passage 1" },
  { value: "passage-2", label: "Passage 2" },
  { value: "passage-3", label: "Passage 3" },
];

const listeningCategories = [
  { value: "", label: "-" },
  { value: "full", label: "Full Test" },
];

const writingCategories = [
  { value: "", label: "-" },
  { value: "map", label: "Map" },
  { value: "graph", label: "Graph" },
  { value: "process", label: "Process" },
];

const WRITING_LABEL = { map: "Map", graph: "Graph", process: "Process" };

function getList(data) {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.results)) return data.results;
  if (Array.isArray(data?.tests)) return data.tests;
  return [];
}

function getPassages(test) {
  return test?.passages || test?.passage_list || [];
}

function getQuestionCount(passage) {
  if (typeof passage?.question_count === "number") return passage.question_count;
  const groups = passage?.question_groups || passage?.groups || [];
  return groups.reduce((total, g) => total + (g.questions || []).length, 0);
}

function getTestQuestionCount(test) {
  if (typeof test?.question_count === "number") return test.question_count;
  return getPassages(test).reduce((total, p) => total + getQuestionCount(p), 0);
}

/**
 * Reading testning turini bitta joyda aniqlaydi.
 * Admin panelda test_format: full | passage_1 | passage_2 | passage_3.
 * Passage yo'q (hali to'ldirilmagan) testlar null qaytaradi va ro'yxatda ko'rinmaydi.
 */
function getReadingMeta(test) {
  const passages = getPassages(test);
  const count = Number(test?.passage_count ?? passages.length) || 0;
  const format = test?.test_format || "full";

  if (count === 0) return null;

  if (format === "full") {
    return count === 3
      ? { category: "full", label: "Full Test", path: `/reading/${test.id}/full` }
      : null;
  }

  if (format.startsWith("passage_") && count >= 1) {
    const number = Number(format.replace("passage_", ""));
    if (![1, 2, 3].includes(number)) return null;
    return {
      category: `passage-${number}`,
      label: `Passage ${number}`,
      passageNumber: number,
      path: `/reading/${test.id}/passage/${number}`,
    };
  }

  return null;
}

export default function Dashboard() {
  const navigate = useNavigate();

  const [user, setUser] = useState(() => {
    try {
      const savedUser = localStorage.getItem("user");
      return savedUser ? JSON.parse(savedUser) : null;
    } catch {
      return null;
    }
  });

  const [checking, setChecking] = useState(true);
  const [activeType, setActiveType] = useState("Reading");
  const [activeCategory, setActiveCategory] = useState("");

  const [readingTests, setReadingTests] = useState([]);
  const [listeningTests, setListeningTests] = useState([]);
  const [writingTests, setWritingTests] = useState([]);
  const [loadingTests, setLoadingTests] = useState(true);
  const [testsError, setTestsError] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(true);

  useEffect(() => {
    let cancelled = false;

    api
      .get("auth/me/")
      .then((response) => {
        if (!cancelled) {
          setUser(response.data);
          localStorage.setItem("user", JSON.stringify(response.data));
        }
      })
      .catch(() => {
        if (!cancelled) {
          clearAuth();
          navigate("/login", { replace: true });
        }
      })
      .finally(() => {
        if (!cancelled) setChecking(false);
      });

    return () => {
      cancelled = true;
    };
  }, [navigate]);

  useEffect(() => {
    let cancelled = false;

    async function loadTests() {
      setLoadingTests(true);
      setTestsError("");

      try {
        const [readingResponse, listeningResponse, writingResponse] =
          await Promise.all([
            api.get("reading/tests/"),
            api.get("listening/tests/"),
            api.get("writing/tests/"),
          ]);
        if (cancelled) return;

        setReadingTests(getList(readingResponse.data));
        setListeningTests(getList(listeningResponse.data));
        setWritingTests(getList(writingResponse.data));
      } catch (error) {
        if (cancelled) return;

        console.error(
          "Testlarni yuklash xatosi:",
          error.response?.status,
          error.response?.data || error.message
        );

        setReadingTests([]);
        setListeningTests([]);
        setWritingTests([]);
        setTestsError(
          `Testlarni yuklab bo‘lmadi. HTTP: ${error.response?.status || "Network error"}`
        );
      } finally {
        if (!cancelled) setLoadingTests(false);
      }
    }

    loadTests();
    return () => {
      cancelled = true;
    };
  }, []);

  function handleLogout() {
    clearAuth();
    localStorage.removeItem("user");
    navigate("/login", { replace: true });
  }

  function changeType(type) {
    setActiveType(type);
    setActiveCategory("");
  }

  const categories =
    activeType === "Reading"
      ? readingCategories
      : activeType === "Listening"
      ? listeningCategories
      : writingCategories;

  const availableTests =
    activeType === "Reading"
      ? readingTests
      : activeType === "Listening"
      ? listeningTests
      : writingTests;

  const filteredTests = useMemo(() => {
    const published = availableTests.filter((t) => t.is_published !== false);

    // ───── WRITING ─────
    if (activeType === "Writing") {
      return published
        .filter((t) => activeCategory === "" || t.test_type === activeCategory)
        .map((t) => ({
          ...t,
          displayTitle: t.title,
          questionCount: 1,
          duration: t.duration_minutes || 20,
          badge: WRITING_LABEL[t.test_type] || "Writing",
          path: `/writing/${t.id}`,
        }));
    }

    // ───── LISTENING ─────
    if (activeType === "Listening") {
      return published.map((t) => ({
        ...t,
        displayTitle: t.title,
        questionCount: t.question_count ?? 40,
        duration: t.duration_minutes || t.duration || 30,
        badge: "Full Test",
        path: `/listening/${t.id}/full`,
      }));
    }

    // ───── READING ─────
    return published
      .map((t) => ({ test: t, meta: getReadingMeta(t) }))
      .filter(({ meta }) => meta && (activeCategory === "" || meta.category === activeCategory))
      .map(({ test, meta }) => {
        const isFull = meta.category === "full";
        const passage = meta.passageNumber
          ? getPassages(test).find((p) => Number(p.number) === meta.passageNumber)
          : null;

        return {
          ...test,
          displayTitle: isFull ? test.title : `${test.title} — ${meta.label}`,
          questionCount: passage ? getQuestionCount(passage) : getTestQuestionCount(test),
          duration: isFull
            ? test.duration_minutes || 60
            : passage?.duration_minutes || test.duration_minutes || 20,
          badge: meta.label,
          path: meta.path,
        };
      });
  }, [availableTests, activeType, activeCategory]);

  function handleStartTest(test) {
    if (!test.path) {
      console.error("Test yo‘nalishi aniqlanmadi:", test);
      return;
    }
    navigate(test.path);
  }

  if (checking) return <p>Hisob tekshirilmoqda...</p>;
  if (!user) return null;

  const activeLabel =
    activeCategory === ""
      ? "All"
      : categories.find((c) => c.value === activeCategory)?.label;

  return (
    <div className={`dashboard ${sidebarOpen ? "sidebar-open" : "sidebar-closed"}`}>
      <aside className="sidebar">
        <button
          className="sidebar-toggle"
          onClick={() => setSidebarOpen(!sidebarOpen)}
          aria-label="Toggle menu"
        >
          {sidebarOpen ? "‹" : "›"}
        </button>

        <h2 className="sidebar-logo">
          englishCenter<span>cds</span>
        </h2>

        <button className="sidebar-item" onClick={() => navigate("/history")}>
          <span className="sidebar-item-icon">📚</span>
          <span className="sidebar-item-text">History</span>
        </button>

        <div className="sidebar-bottom">
          <div className="user-info">
            <div className="user-avatar">
              {user?.username?.charAt(0).toUpperCase() || "U"}
            </div>
            <div>
              <h4>{user?.username}</h4>
              <p>IELTS Student</p>
            </div>
          </div>

          <button className="logout-btn" onClick={handleLogout}>
            ↪ Logout
          </button>
        </div>
      </aside>

      <main className="dashboard-main">
        <header className="dashboard-header">
          <div>
            <h1>Dashboard</h1>
            <p>Start today!</p>
          </div>
          <div className="header-badge">IELTS Practice</div>
        </header>

        <div className="test-controls">
          <div className="type-tabs">
            {[
              ["Reading", "📖 Reading"],
              ["Listening", "🎧 Listening"],
              ["Writing", "✍️ Writing"],
            ].map(([type, label]) => (
              <button
                key={type}
                className={activeType === type ? "selected" : ""}
                onClick={() => changeType(type)}
              >
                {label}
              </button>
            ))}
          </div>

          <select
            value={activeCategory}
            onChange={(event) => setActiveCategory(event.target.value)}
            aria-label="Test turini tanlash"
          >
            {categories.map((category) => (
              <option key={category.value} value={category.value}>
                {category.label}
              </option>
            ))}
          </select>
        </div>

        <div className="section-headingd">
          <div>
            <h2>
              {activeType} — {activeLabel}
            </h2>
            <p>{filteredTests.length} ta test topildi</p>
          </div>
        </div>

        {loadingTests ? (
          <p className="empty-tests">Testlar yuklanmoqda...</p>
        ) : testsError ? (
          <p className="empty-tests">{testsError}</p>
        ) : (
          <>
            <div className="test-grid">
              {filteredTests.map((test) => (
                <article
                  className="test-card"
                  key={`${activeType}-${test.id}-${test.path}`}
                >
                  <div className="test-card-top">
                    <div className="test-icon">
                      {activeType === "Reading"
                        ? "📖"
                        : activeType === "Listening"
                        ? "🎧"
                        : "✍️"}
                    </div>
                    <span className="level-badge">{test.badge}</span>
                  </div>

                  <h3>{test.displayTitle}</h3>

                  <p className="test-description">
                    {test.description || `${activeType} practice test`}
                  </p>

                  <div className="test-meta">
                    <span>☰ {test.questionCount} questions</span>
                    <span>◷ {test.duration} minutes</span>
                  </div>

                  <button className="start-test-btn" onClick={() => handleStartTest(test)}>
                    Start Test →
                  </button>
                </article>
              ))}
            </div>

            {filteredTests.length === 0 && (
              <p className="empty-tests">
                Bu kategoriya uchun hozircha test mavjud emas.
              </p>
            )}
          </>
        )}
      </main>
    </div>
  );
}
