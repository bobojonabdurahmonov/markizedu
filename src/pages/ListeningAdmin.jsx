import { useEffect, useMemo, useState } from "react";
import api from "../api";
import "./ListeningAdmin.css";


// =========================================================
// CONSTANTS
// =========================================================

const QUESTION_TYPES = [
  {
    value: "multiple_choice",
    label: "Multiple Choice",
    description: "A, B yoki C dan bitta javob",
  },
  {
    value: "multiple_answer",
    label: "Multiple Answer",
    description: "Bir nechta to'g'ri javob",
  },
  {
    value: "sentence_completion",
    label: "Sentence Completion",
    description: "Gapni to'ldirish",
  },
  {
    value: "note_completion",
    label: "Note Completion",
    description: "Note to'ldirish",
  },
  {
    value: "table_completion",
    label: "Table Completion",
    description: "Jadvalni to'ldirish",
  },
  {
    value: "summary_completion",
    label: "Summary Completion",
    description: "Summary to'ldirish",
  },
  {
    value: "form_completion",
    label: "Form Completion",
    description: "Formani to'ldirish",
  },
  {
    value: "matching",
    label: "Matching",
    description: "Variantlarni moslashtirish",
  },
  {
    value: "map_labeling",
    label: "Map / Plan Labeling",
    description: "Xaritadagi joylarni belgilash",
  },
  {
    value: "short_answer",
    label: "Short Answer",
    description: "Qisqa javob",
  },
];

const DEFAULT_SECTIONS = [1, 2, 3, 4];
const DEFAULT_INSTRUCTIONS = {
  multiple_choice: "Choose the correct letter, A, B or C.",
  multiple_answer: "Choose TWO letters, A-E.",
  sentence_completion: "Complete the sentences below. Write NO MORE THAN TWO WORDS for each answer.",
  note_completion: "Complete the notes below. Write NO MORE THAN TWO WORDS AND/OR A NUMBER for each answer.",
  table_completion: "Complete the table below. Write NO MORE THAN TWO WORDS AND/OR A NUMBER for each answer.",
  summary_completion: "Complete the summary below. Write NO MORE THAN TWO WORDS for each answer.",
  form_completion: "Complete the form below. Write NO MORE THAN TWO WORDS AND/OR A NUMBER for each answer.",
  matching: "Choose the correct letter next to each question.",
  map_labeling: "Label the map below. Write the correct letter next to each question.",
  short_answer: "Answer the questions below. Write NO MORE THAN THREE WORDS for each answer.",
};

const CHOICE_TYPES = ["multiple_choice", "multiple_answer", "matching", "map_labeling"];

const INLINE_TYPES = [
  "sentence_completion",
  "note_completion",
  "table_completion",
  "summary_completion",
  "form_completion",
];

const TYPE_ALIASES = {
  mcq: "multiple_choice",
  ma: "multiple_answer",
  sentence: "sentence_completion",
  note: "note_completion",
  table: "table_completion",
  summary: "summary_completion",
  form: "form_completion",
  map: "map_labeling",
  plan: "map_labeling",
  short: "short_answer",
};

const SAMPLE_JSON = JSON.stringify(
  {
    sections: [
      {
        number: 3,
        title: "Section 3",
        instructions: "Listen to a discussion between two students and a tutor.",
        question_groups: [
          {
            type: "multiple_choice",
            title: "Questions 21-22",
            questions: [
              {
                prompt: "Why did Anna choose this topic?",
                options: ["It was recommended by a tutor", "She had read about it", "It relates to her job"],
                answer: "B",
              },
            ],
          },
          {
            type: "multiple_answer",
            title: "Questions 23-24",
            instructions: "Choose TWO letters, A-E.",
            questions: [
              {
                prompt: "Which TWO problems did they mention?",
                options: ["Cost", "Time", "Equipment", "Weather", "Permission"],
                answer: ["A", "C"],
              },
            ],
          },
          {
            type: "matching",
            title: "Questions 25-27",
            options: ["Too expensive", "Out of date", "Very useful", "Hard to find"],
            questions: [
              { prompt: "Textbook", answer: "B" },
              { prompt: "Online course", answer: "C" },
              { prompt: "Journal article", answer: "D" },
            ],
          },
          {
            type: "map_labeling",
            title: "Questions 28-30",
            options: ["Library", "Cafe", "Lab", "Gym"],
            questions: [
              { prompt: "Reception", answer: "A" },
              { prompt: "Student cafe", answer: "B" },
            ],
          },
          {
            type: "sentence_completion",
            title: "Questions 31-32",
            questions: [
              { prompt: "The report is due on ____ .", answer: "Friday" },
              { prompt: "They will use a ____ for the survey.", answer: "questionnaire / questionnaires" },
            ],
          },
        ],
      },
    ],
  },
  null,
  2
);

const stripLetter = (o) => String(o ?? "").replace(/^[A-Za-z][.)]\s+/, "").trim();

// Jadval: matn <-> obyekt
function tableToText(t) {
  if (!t || !Array.isArray(t.rows)) return "";
  return [t.columns || [], ...t.rows].map((r) => r.join(" | ")).join("\n");
}

function textToTable(text) {
  const lines = String(text || "").split("\n").map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return null;
  const rows = lines.map((l) => l.split("|").map((c) => c.trim()));
  return { columns: rows[0], rows: rows.slice(1) };
}

function countBlanks(t) {
  if (!t) return 0;
  return (t.rows.flat().join(" ").match(/_{2,}/g) || []).length;
}

// Savol raqamlari 1..40 bo'yicha uzluksiz
function renumber(list) {
  let n = 1;
  return list.map((s) => ({
    ...s,
    question_groups: s.question_groups.map((g) => ({
      ...g,
      questions: g.questions.map((q) => ({ ...q, number: n++ })),
    })),
  }));
}

function toPayloadAnswer(type, a) {
  if (type === "multiple_answer") {
    const arr = Array.isArray(a) ? a : String(a ?? "").split(/[\s,;/]+/);
    return arr.map((x) => String(x).trim().toUpperCase()).filter(Boolean);
  }
  if (["multiple_choice", "matching", "map_labeling"].includes(type)) {
    const s = Array.isArray(a) ? a[0] : a;
    return String(s ?? "").trim().toUpperCase();
  }
  if (Array.isArray(a)) return a.map((x) => String(x).trim()).filter(Boolean);
  const s = String(a ?? "").trim();
  return s.includes("/") ? s.split("/").map((x) => x.trim()).filter(Boolean) : s;
}

function buildGroupsPayload(groups) {
  return groups.map((g, gi) => ({
    title: g.title || "",
    heading: (g.heading || "").trim() || null,

    instructions:
      (g.instructions || "").trim() ||
      DEFAULT_INSTRUCTIONS[g.question_type] ||
      "Answer the questions.",

    question_type: g.question_type,
    order: gi + 1,
    image: g.image || null,
    table: textToTable(g.table_text),

    questions: (g.questions || []).map((q) => ({
      number: q.number,
      prompt: q.prompt || "",
      subheading: (q.subheading || "").trim() || null,
      pre_text: (q.pre_text || "").trim() || null,    // ← qo'shing
      post_text: (q.post_text || "").trim() || null,

      options: CHOICE_TYPES.includes(g.question_type)
        ? (q.options || [])
            .map((o) => String(o).trim())
            .filter(Boolean)
        : [],

      correct_answer: toPayloadAnswer(
        g.question_type,
        q.correct_answer
      ),

      explanation: q.explanation || "",
      points: Number(q.points) || 1,
    })),
  }));
}

function jsonToGroup(raw, gi) {
  const rawType = String(raw.question_type || raw.type || "").toLowerCase().trim();
  const type = TYPE_ALIASES[rawType] || rawType;

  if (!QUESTION_TYPES.some((t) => t.value === type)) {
    throw new Error(`${gi + 1}-guruh: noma’lum savol turi “${rawType}”.`);
  }

  const list = raw.questions || raw.items || [];
  if (!Array.isArray(list) || !list.length) {
    throw new Error(`${gi + 1}-guruh: savollar yo‘q.`);
  }

  const groupOptions = Array.isArray(raw.options) ? raw.options.map(stripLetter) : null;

  return {
    id: null,
    title: String(raw.title || ""),
    heading: raw.heading ? String(raw.heading) : "",
    instructions: String(raw.instructions || DEFAULT_INSTRUCTIONS[type] || ""),
    question_type: type,
    order: gi + 1,
    image: raw.image || null,
    table_text: raw.table ? tableToText(raw.table) : "",
    questions: list.map((q) => {
      const own = Array.isArray(q.options) ? q.options.map(stripLetter) : null;
      const opts = own || (groupOptions ? [...groupOptions] : []);
      const ans = q.answer ?? q.correct_answer ?? "";

      return {
        id: null,
        number: 1,
        prompt: q.prompt || (raw.table ? `Table blank ${q.number ?? ""}`.trim() : ""),
        subheading: q.subheading ? String(q.subheading) : "",
        pre_text: (q.pre_text || "").trim() || null,
        post_text: (q.post_text || "").trim() || null,
        options: CHOICE_TYPES.includes(type) ? opts : [],
        correct_answer:
          type === "multiple_answer"
            ? toPayloadAnswer(type, ans)
            : Array.isArray(ans)
              ? ans.join(" / ")
              : String(ans),
        explanation: String(q.explanation || ""),
        points: Number(q.points) || 1,
      };
    }),
  };
}

function jsonToSections(data, fallbackNumber) {
  let list;
  let multi = false;

  if (Array.isArray(data)) {
    if (data.length && data.every((x) => x && (x.question_type || x.type))) {
      list = [{ number: fallbackNumber, question_groups: data }];
    } else {
      list = data;
      multi = true;
    }
  } else if (Array.isArray(data?.sections)) {
    list = data.sections;
    multi = true;
  } else if (data?.question_groups || data?.groups) {
    list = [data];
  } else if (data?.questions) {
    list = [{ number: fallbackNumber, question_groups: [data] }];
  } else {
    throw new Error("JSON formati tanilmadi: “sections” yoki “question_groups” kerak.");
  }

  return list.map((s, idx) => {
    const number = Number(s.number) || (multi ? idx + 1 : fallbackNumber);

    if (!DEFAULT_SECTIONS.includes(number)) {
      throw new Error(`Section raqami 1–4 bo‘lishi kerak (kelgan: ${number}).`);
    }

    return {
      number,
      title: s.title ?? null,
      instructions: s.instructions ?? null,
      groups: (s.question_groups || s.groups || []).map(jsonToGroup),
    };
  });
}


// =========================================================
// HELPERS
// =========================================================

function emptyQuestion(number = 1) {
  return {
    id: null,
    number,
    prompt: "",
    subheading: "",
    options: [],
    correct_answer: "",
    explanation: "",
    points: 1,
    pre_text: "",
    post_text: "",
  };
}

function emptyGroup(order = 1) {
  return {
    id: null,
    title: "",
    heading: "",
    instructions: "",
    question_type: "multiple_choice",
    order,
    image: null,
    table_text: "",
    questions: [emptyQuestion(1)],
  };
}

function emptySection(number) {
  return {
    id: null,
    test: null,
    number,
    title: `Section ${number}`,
    instructions: "",
    order: number,
    question_groups: [],
  };
}

function normalizeQuestion(question) {
  return {
    id: question.id ?? null,
    number: Number(question.number || 1),
    prompt: question.prompt || "",
    subheading: question.subheading || "",
    pre_text: question.pre_text || "",
    post_text: question.post_text || "",
    options: Array.isArray(question.options)
      ? question.options
      : [],
    correct_answer:
      question.correct_answer ?? "",
    explanation:
      question.explanation || "",
    points: Number(
      question.points || 1
    ),
  };
}

function normalizeGroup(group) {
  return {
    id: group.id ?? null,
    title: group.title || "",
    heading: group.heading || "",
    instructions: group.instructions || "",
    question_type: group.question_type || "multiple_choice",
    order: Number(group.order || 1),
    image: group.image || null,
    table_text: tableToText(group.table),
    questions: (group.questions || []).map(normalizeQuestion),
  };
}

function normalizeSection(section) {
  return {
    id: section.id ?? null,
    test:
      section.test ?? null,
    number: Number(
      section.number
    ),
    title:
      section.title ||
      `Section ${section.number}`,
    instructions:
      section.instructions || "",
    order: Number(
      section.order ||
        section.number
    ),
    question_groups: (
      section.question_groups ||
      []
    ).map(
      normalizeGroup
    ),
  };
}


// =========================================================
// MAIN COMPONENT
// =========================================================

export default function ListeningAdmin() {
  const [tests, setTests] = useState([]);

  const [loading, setLoading] =
    useState(true);

  const [saving, setSaving] =
    useState(false);

  const [error, setError] =
    useState("");

  const [success, setSuccess] =
    useState("");

  const [selectedTestId, setSelectedTestId] =
    useState(null);

  const [test, setTest] =
    useState(null);

  const [sections, setSections] =
    useState([]);
  const numberedSections = useMemo(
    () => renumber(sections),
    [sections]
  );

  const [activeSection, setActiveSection] =
    useState(1);

  const [audioFile, setAudioFile] =
    useState(null);

  const [creating, setCreating] =
    useState(false);

  const [search, setSearch] =
    useState("");

  const [jsonOpen, setJsonOpen] = useState(false);
  const [jsonText, setJsonText] = useState("");
  const [jsonError, setJsonError] = useState("");


  // =======================================================
  // LOAD TESTS
  // =======================================================

  async function loadTests() {
    try {
      setLoading(true);
      setError("");

      const response =
        await api.get(
          "listening/admin/tests/"
        );

      setTests(
        Array.isArray(
          response.data
        )
          ? response.data
          : response.data.results ||
              []
      );
    } catch (err) {
      console.error(err);

      setError(
        err.response?.data?.detail ||
          "Listening testlarni yuklashda xatolik."
      );
    } finally {
      setLoading(false);
    }
  }


  useEffect(() => {
    loadTests();
  }, []);


  // =======================================================
  // FILTER
  // =======================================================

  const filteredTests =
    useMemo(() => {
      const value =
        search
          .trim()
          .toLowerCase();

      if (!value) {
        return tests;
      }

      return tests.filter(
        (item) =>
          String(
            item.title || ""
          )
            .toLowerCase()
            .includes(value)
      );
    }, [
      tests,
      search,
    ]);


  // =======================================================
  // CREATE NEW TEST
  // =======================================================

  function createNewTest() {
    setSelectedTestId(null);

    setTest({
      id: null,
      title: "",
      description: "",
      audio: null,
      audio_url: null,
      is_published: false,
      created_at: null,
    });

    setSections(
      DEFAULT_SECTIONS.map(
        (number) =>
          emptySection(
            number
          )
      )
    );

    setAudioFile(null);

    setActiveSection(1);

    setError("");

    setSuccess("");

    setCreating(true);
  }


  // =======================================================
  // EDIT TEST
  // =======================================================

  async function openTest(
    testId
  ) {
    try {
      setLoading(true);
      setError("");

      const response =
        await api.get(
          `listening/admin/tests/${testId}/`
        );

      const data =
        response.data;

      setSelectedTestId(
        testId
      );

      setTest({
        ...data,
        id: testId,
      });

      const loadedSections =
        (
          data.sections ||
          []
        ).map(
          normalizeSection
        );

      const finalSections =
        DEFAULT_SECTIONS.map(
          (number) => {
            const existing =
              loadedSections.find(
                (section) =>
                  Number(
                    section.number
                  ) ===
                  number
              );

            return (
              existing ||
              emptySection(
                number
              )
            );
          }
        );

      setSections(
        finalSections
      );

      setAudioFile(null);

      setActiveSection(1);

      setCreating(true);
    } catch (err) {
      console.error(err);

      setError(
        err.response?.data?.detail ||
          "Listening testni ochishda xatolik."
      );
    } finally {
      setLoading(false);
    }
  }


  // =======================================================
  // BACK TO LIST
  // =======================================================

  function closeEditor() {
    setCreating(false);
    setSelectedTestId(null);
    setTest(null);
    setSections([]);
    setAudioFile(null);
    setError("");
    setSuccess("");
  }


  // =======================================================
  // TEST FIELD
  // =======================================================

  function updateTestField(
    field,
    value
  ) {
    setTest(
      (prev) => ({
        ...prev,
        [field]: value,
      })
    );
  }


  // =======================================================
  // SECTION
  // =======================================================

  function updateSection(
    sectionNumber,
    field,
    value
  ) {
    setSections(
      (prev) =>
        prev.map(
          (section) =>
            section.number ===
            sectionNumber
              ? {
                  ...section,
                  [field]:
                    value,
                }
              : section
        )
    );
  }


  function getActiveSection() {
    return (
      numberedSections.find(
        (section) => section.number === activeSection
      ) || null
    );
  }


  // =======================================================
  // GROUP
  // =======================================================

  function addGroup() {
    setSections(
      (prev) =>
        prev.map(
          (section) => {
            if (
              section.number !==
              activeSection
            ) {
              return section;
            }

            const nextOrder =
              section.question_groups
                .length + 1;

            return {
              ...section,
              question_groups: [
                ...section.question_groups,
                emptyGroup(
                  nextOrder
                ),
              ],
            };
          }
        )
    );
  }


  function updateGroup(
    groupIndex,
    field,
    value
  ) {
    setSections(
      (prev) =>
        prev.map(
          (section) => {
            if (
              section.number !==
              activeSection
            ) {
              return section;
            }

            const groups = [
              ...section.question_groups,
            ];

            groups[
              groupIndex
            ] = {
              ...groups[
                groupIndex
              ],
              [field]:
                value,
            };

            return {
              ...section,
              question_groups:
                groups,
            };
          }
        )
    );
  }


  function removeGroup(
    groupIndex
  ) {
    if (
      !window.confirm(
        "Bu question group va ichidagi savollar o'chiriladi. Davom etasizmi?"
      )
    ) {
      return;
    }

    setSections(
      (prev) =>
        prev.map(
          (section) => {
            if (
              section.number !==
              activeSection
            ) {
              return section;
            }

            const groups =
              section.question_groups.filter(
                (_, index) =>
                  index !==
                  groupIndex
              );

            return {
              ...section,
              question_groups:
                groups.map(
                  (
                    group,
                    index
                  ) => ({
                    ...group,
                    order:
                      index +
                      1,
                  })
                ),
            };
          }
        )
    );
  }


  // =======================================================
  // QUESTION
  // =======================================================

  function addQuestion(
    groupIndex
  ) {
    setSections(
      (prev) =>
        prev.map(
          (section) => {
            if (
              section.number !==
              activeSection
            ) {
              return section;
            }

            const groups =
              section.question_groups.map(
                (
                  group,
                  index
                ) => {
                  if (
                    index !==
                    groupIndex
                  ) {
                    return group;
                  }

                  const nextNumber =
                    group.questions
                      .length +
                    1;

                  return {
                    ...group,
                    questions: [
                      ...group.questions,
                      emptyQuestion(
                        nextNumber
                      ),
                    ],
                  };
                }
              );

            return {
              ...section,
              question_groups:
                groups,
            };
          }
        )
    );
  }


  function updateQuestion(
    groupIndex,
    questionIndex,
    field,
    value
  ) {
    setSections(
      (prev) =>
        prev.map(
          (section) => {
            if (
              section.number !==
              activeSection
            ) {
              return section;
            }

            const groups =
              section.question_groups.map(
                (
                  group,
                  gi
                ) => {
                  if (
                    gi !==
                    groupIndex
                  ) {
                    return group;
                  }

                  const questions =
                    group.questions.map(
                      (
                        question,
                        qi
                      ) =>
                        qi ===
                        questionIndex
                          ? {
                              ...question,
                              [field]:
                                value,
                            }
                          : question
                    );

                  return {
                    ...group,
                    questions,
                  };
                }
              );

            return {
              ...section,
              question_groups:
                groups,
            };
          }
        )
    );
  }


  function removeQuestion(
    groupIndex,
    questionIndex
  ) {
    setSections(
      (prev) =>
        prev.map(
          (section) => {
            if (
              section.number !==
              activeSection
            ) {
              return section;
            }

            const groups =
              section.question_groups.map(
                (
                  group,
                  gi
                ) => {
                  if (
                    gi !==
                    groupIndex
                  ) {
                    return group;
                  }

                  const questions =
                    group.questions
                      .filter(
                        (
                          _,
                          qi
                        ) =>
                          qi !==
                          questionIndex
                      )
                      .map(
                        (
                          question,
                          index
                        ) => ({
                          ...question,
                          number:
                            index +
                            1,
                        })
                      );

                  return {
                    ...group,
                    questions,
                  };
                }
              );

            return {
              ...section,
              question_groups:
                groups,
            };
          }
        )
    );
  }


  // =======================================================
  // OPTIONS
  // =======================================================

  function addOption(
    groupIndex,
    questionIndex
  ) {
    setSections(
      (prev) =>
        prev.map(
          (section) => {
            if (
              section.number !==
              activeSection
            ) {
              return section;
            }

            const groups =
              section.question_groups.map(
                (
                  group,
                  gi
                ) => {
                  if (
                    gi !==
                    groupIndex
                  ) {
                    return group;
                  }

                  const questions =
                    group.questions.map(
                      (
                        question,
                        qi
                      ) => {
                        if (
                          qi !==
                          questionIndex
                        ) {
                          return question;
                        }

                        return {
                          ...question,
                          options: [
                            ...question.options,
                            "",
                          ],
                        };
                      }
                    );

                  return {
                    ...group,
                    questions,
                  };
                }
              );

            return {
              ...section,
              question_groups:
                groups,
            };
          }
        )
    );
  }


  function updateOption(
    groupIndex,
    questionIndex,
    optionIndex,
    value
  ) {
    setSections(
      (prev) =>
        prev.map(
          (section) => {
            if (
              section.number !==
              activeSection
            ) {
              return section;
            }

            const groups =
              section.question_groups.map(
                (
                  group,
                  gi
                ) => {
                  if (
                    gi !==
                    groupIndex
                  ) {
                    return group;
                  }

                  const questions =
                    group.questions.map(
                      (
                        question,
                        qi
                      ) => {
                        if (
                          qi !==
                          questionIndex
                        ) {
                          return question;
                        }

                        const options =
                          [
                            ...question.options,
                          ];

                        options[
                          optionIndex
                        ] =
                          value;

                        return {
                          ...question,
                          options,
                        };
                      }
                    );

                  return {
                    ...group,
                    questions,
                  };
                }
              );

            return {
              ...section,
              question_groups:
                groups,
            };
          }
        )
    );
  }


  function removeOption(
    groupIndex,
    questionIndex,
    optionIndex
  ) {
    setSections(
      (prev) =>
        prev.map(
          (section) => {
            if (
              section.number !==
              activeSection
            ) {
              return section;
            }

            const groups =
              section.question_groups.map(
                (
                  group,
                  gi
                ) => {
                  if (
                    gi !==
                    groupIndex
                  ) {
                    return group;
                  }

                  const questions =
                    group.questions.map(
                      (
                        question,
                        qi
                      ) => {
                        if (
                          qi !==
                          questionIndex
                        ) {
                          return question;
                        }

                        const options =
                          question.options.filter(
                            (
                              _,
                              oi
                            ) =>
                              oi !==
                              optionIndex
                          );

                        return {
                          ...question,
                          options,
                        };
                      }
                    );

                  return {
                    ...group,
                    questions,
                  };
                }
              );

            return {
              ...section,
              question_groups:
                groups,
            };
          }
        )
    );
  }

  function copyOptionsToGroup(groupIndex, questionIndex) {
    setSections((prev) =>
      prev.map((section) => {
        if (section.number !== activeSection) return section;
        return {
          ...section,
          question_groups: section.question_groups.map((group, gi) => {
            if (gi !== groupIndex) return group;
            const source = group.questions[questionIndex].options;
            return {
              ...group,
              questions: group.questions.map((q) => ({ ...q, options: [...source] })),
            };
          }),
        };
      })
    );
  }

  function syncTableQuestions(groupIndex) {
    setSections((prev) =>
      prev.map((section) => {
        if (section.number !== activeSection) return section;
        return {
          ...section,
          question_groups: section.question_groups.map((g, gi) => {
            if (gi !== groupIndex) return g;
            const need = countBlanks(textToTable(g.table_text));
            const qs = g.questions.slice(0, need);
            while (qs.length < need) qs.push(emptyQuestion(qs.length + 1));
            return { ...g, questions: qs };
          }),
        };
      })
    );
  }
  
  async function uploadGroupImage(groupIndex, file) {
      if (!file) return;
    
      try {
        setError("");
    
        const fd = new FormData();
        fd.append("image", file);
    
        const { data } = await api.post(
          "listening/admin/upload-image/",
          fd
        );
    
        updateGroup(groupIndex, "image", data.path);
    
        setSuccess("Rasm muvaffaqiyatli yuklandi.");
      } catch (err) {
        console.error(err);
    
        setError(
          err.response?.data?.detail ||
          "Rasmni yuklashda xatolik."
        );
      }
    }
  
  function importQuestionsJson(raw) {
    setJsonError("");
    setSuccess("");
  
    let incoming;
    try {
      incoming = jsonToSections(JSON.parse(raw), activeSection);
    } catch (e) {
      setJsonError(e instanceof SyntaxError ? `JSON sintaksis xatosi: ${e.message}` : e.message);
      return;
    }
  
    const hasData = incoming.some(
      (inc) => sections.find((s) => s.number === inc.number)?.question_groups.length
    );
    if (hasData && !window.confirm("Mavjud question group’lar JSON bilan almashtiriladi. Davom etasizmi?")) {
      return;
    }
  
    setSections((prev) =>
      prev.map((s) => {
        const inc = incoming.find((i) => i.number === s.number);
        return inc
          ? {
              ...s,
              title: inc.title ?? s.title,
              instructions: inc.instructions ?? s.instructions,
              question_groups: inc.groups,
            }
          : s;
      })
    );
  
    const count = incoming.reduce((n, i) => n + i.groups.reduce((m, g) => m + g.questions.length, 0), 0);
    setJsonText("");
    setJsonOpen(false);
    setSuccess(`JSON yuklandi: ${count} ta savol. Rasmli guruhlarga rasmni yuklab, “Saqlash” ni bosing.`);
  }
  
  async function onJsonFile(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      importQuestionsJson(await file.text());
    } catch {
      setJsonError("Faylni o‘qib bo‘lmadi.");
    }
  }


  // =======================================================
  // SAVE TEST
  // =======================================================

  const saveTest = async () => {
    if (saving) return;
  
    if (!test?.title?.trim()) {
      setError("Test nomini kiriting.");
      return;
    }
  
    // Modelda audio majburiy bo'lgani uchun
    // yangi testga audio talab qilamiz.
    if (!test.id && !audioFile) {
      setError("Yangi test uchun audio fayl tanlang.");
      return;
    }
  
    setSaving(true);
    setError("");
    setSuccess("");
  
    try {
      let testId = test.id;
  
      // =========================================
      // 1. TESTNI YARATISH
      // =========================================
  
      const testFormData = new FormData();
  
      testFormData.append("title", test.title.trim());
      testFormData.append("description", test.description || "");
      testFormData.append(
        "is_published",
        test.is_published ? "true" : "false"
      );
  
      if (audioFile) {
        testFormData.append("audio", audioFile);
      }
  
      if (!testId) {
        const response = await api.post(
          "listening/admin/tests/",
          testFormData
        );
  
        testId = response.data.id;
  
        if (!testId) {
          throw new Error("Backend test ID qaytarmadi.");
        }
      } else {
        // =========================================
        // 2. MAVJUD TESTNI UPDATE QILISH
        // =========================================
  
        await api.patch(
          `listening/admin/tests/${testId}/`,
          testFormData
        );
      }
  
      // =========================================
      // 3. BACKENDDAN SECTIONLARNI OLISH
      // =========================================
  
      const detailResponse = await api.get(
        `listening/admin/tests/${testId}/`
      );
  
      const backendSections = (
        detailResponse.data.sections || []
      ).map(normalizeSection);
  
      if (backendSections.length !== 4) {
        throw new Error(
          `Backend 4 ta Section qaytarishi kerak. Hozir: ${backendSections.length} ta.`
        );
      }
  
      // =========================================
      // 4. LOCAL SECTION + BACKEND ID
      // =========================================
  
      const mergedSections = DEFAULT_SECTIONS.map((number) => {
        const localSection = sections.find(
          (section) => Number(section.number) === number
        );
  
        const backendSection = backendSections.find(
          (section) => Number(section.number) === number
        );
  
        if (!backendSection?.id) {
          throw new Error(
            `Section ${number} uchun backend ID topilmadi.`
          );
        }
  
        return {
          ...(localSection || emptySection(number)),
  
          id: backendSection.id,
          test: testId,
          number: backendSection.number,
          title:
            localSection?.title ||
            backendSection.title ||
            `Section ${number}`,
          instructions:
            localSection?.instructions ?? "",
          order: number,
          question_groups:
            localSection?.question_groups || [],
        };
      });
  
      // Barcha savollarni 1–40 tartibida raqamlash
      const sectionsToSave = renumber(mergedSections);

      for (const s of sectionsToSave) {  
          for (const g of s.question_groups || []) {
            if (g.table_text) {
              const need = countBlanks(textToTable(g.table_text));
              if (need !== g.questions.length) {
                throw new Error(
                  `Section ${s.number}, "${g.title || "jadval"}": jadvalda ${need} ta bo'sh joy bor, savollar esa ${g.questions.length} ta. "Savollarni moslash" tugmasini bosing.`
                );
              }
            }
          }
        }
  
      // =========================================
      // 5. SECTIONLARNI SAQLASH
      // =========================================
  
      for (const section of sectionsToSave) {
        const payload = {
          number: section.number,
          title: section.title || `Section ${section.number}`,
          instructions: section.instructions || "",
          order: section.order || section.number,
  
          question_groups: buildGroupsPayload(
            section.question_groups || []
          ),
        };
  
        await api.patch(
          `listening/admin/sections/${section.id}/`,
          payload
        );
      }
  
      // =========================================
      // 6. YAKUNIY MA'LUMOTLARNI OLISH
      // =========================================
  
      const finalResponse = await api.get(
        `listening/admin/tests/${testId}/`
      );
  
      const finalSections = (
        finalResponse.data.sections || []
      ).map(normalizeSection);
  
      setSections(finalSections);
  
      setTest({
        ...finalResponse.data,
        id: testId,
      });
  
      setSelectedTestId(testId);
      setAudioFile(null);
  
      await loadTests();
  
      setSuccess("Listening test muvaffaqiyatli saqlandi.");
  
    } catch (err) {
      console.error("SAVE LISTENING ERROR:", err);
      console.error("Backend response:", err.response?.data);
  
      let message = "Saqlashda xatolik yuz berdi.";
  
      if (err.response?.status === 401) {
        message = "Login muddati tugagan. Qaytadan login qiling.";
      } else if (err.response?.status === 403) {
        message = "Bu amal uchun admin ruxsati kerak.";
      } else if (err.response?.data) {
        message =
          typeof err.response.data === "string"
            ? err.response.data
            : JSON.stringify(err.response.data);
      } else if (err.message) {
        message = err.message;
      }
  
      setError(message);
  
    } finally {
      setSaving(false);
    }
  };

  // =======================================================
  // DELETE TEST
  // =======================================================

  async function deleteTest(
    testId
  ) {
    if (
      !window.confirm(
        "Bu Listening test va barcha section/questionlar o'chiriladi. Davom etasizmi?"
      )
    ) {
      return;
    }

    try {
      setError("");

      await api.delete(
        `listening/admin/tests/${testId}/`
      );

      if (
        selectedTestId ===
        testId
      ) {
        closeEditor();
      }

      await loadTests();

      setSuccess(
        "Listening test o'chirildi."
      );
    } catch (err) {
      console.error(err);

      setError(
        err.response?.data?.detail ||
          "Testni o'chirishda xatolik."
      );
    }
  }


  // =======================================================
  // RENDER TEST LIST
  // =======================================================

  if (!creating) {
    return (
      <div className="lap-page">

        <div className="lap-page-head">

          <div>
            <div className="lap-eyebrow">
              IELTS LISTENING
            </div>

            <h1>
              Listening Tests
            </h1>

            <p>
              Listening testlar,
              audio va savollarni
              boshqaring.
            </p>
          </div>

          <button
            className="lap-primary-btn"
            onClick={
              createNewTest
            }
          >
            <span>
              +
            </span>

            Yangi Listening test
          </button>

        </div>


        {error && (
          <div className="lap-alert error">
            {error}
          </div>
        )}

        {success && (
          <div className="lap-alert success">
            {success}
          </div>
        )}


        <div className="lap-toolbar">

          <div className="lap-search">
            <span>
              ⌕
            </span>

            <input
              value={
                search
              }
              onChange={(
                event
              ) =>
                setSearch(
                  event.target.value
                )
              }
              placeholder="Listening test qidirish..."
            />
          </div>

          <div className="lap-count">
            {filteredTests.length}
            {" "}
            ta test
          </div>

        </div>


        {loading ? (
          <div className="lap-loading">
            <div className="lap-spinner" />
            <p>
              Listening testlar
              yuklanmoqda...
            </p>
          </div>
        ) : filteredTests.length ===
          0 ? (
          <div className="lap-empty">

            <div className="lap-empty-icon">
              🎧
            </div>

            <h2>
              Hozircha Listening test yo'q
            </h2>

            <p>
              Birinchi Listening
              testingizni yarating.
            </p>

            <button
              className="lap-primary-btn"
              onClick={
                createNewTest
              }
            >
              + Test yaratish
            </button>

          </div>
        ) : (
          <div className="lap-test-grid">

            {filteredTests.map(
              (item) => (
                <article
                  className="lap-test-card"
                  key={
                    item.id
                  }
                >

                  <div className="lap-card-top">

                    <div className="lap-audio-icon">
                      🎧
                    </div>

                    <span
                      className={`lap-status ${
                        item.is_published
                          ? "published"
                          : "draft"
                      }`}
                    >
                      {item.is_published
                        ? "Published"
                        : "Draft"}
                    </span>

                  </div>


                  <h3>
                    {item.title}
                  </h3>

                  <p>
                    {item.description ||
                      "IELTS Listening test"}
                  </p>


                  <div className="lap-meta">

                    <span>
                      🎧 Audio
                    </span>

                    <span>
                      4 Sections
                    </span>

                    <span>
                      {item.section_count ??
                        item.sections?.length ??
                        0}{" "}
                      sections
                    </span>

                  </div>


                  <div className="lap-card-actions">

                    <button
                      className="lap-edit-btn"
                      onClick={() =>
                        openTest(
                          item.id
                        )
                      }
                    >
                      Edit
                    </button>

                    <button
                      className="lap-delete-btn"
                      onClick={() =>
                        deleteTest(
                          item.id
                        )
                      }
                    >
                      Delete
                    </button>

                  </div>

                </article>
              )
            )}

          </div>
        )}
      </div>
    );
  }


  // =======================================================
  // EDITOR
  // =======================================================

  const activeSectionData =
    getActiveSection();


  const totalQuestions =
    sections.reduce(
      (
        total,
        section
      ) =>
        total +
        section.question_groups.reduce(
          (
            groupTotal,
            group
          ) =>
            groupTotal +
            group.questions.length,
          0
        ),
      0
    );


  return (
    <div className="lap-page">

      {/* ================================================= */}
      {/* HEADER */}
      {/* ================================================= */}

      <div className="lap-editor-head">

        <div className="lap-editor-title">

          <button
            className="lap-back-btn"
            onClick={
              closeEditor
            }
          >
            ←
          </button>

          <div>

            <div className="lap-eyebrow">
              LISTENING EDITOR
            </div>

            <h1>
              {test?.id
                ? "Listening testni tahrirlash"
                : "Yangi Listening test"}
            </h1>

          </div>

        </div>


        <div className="lap-editor-actions">

          <button
            className="lap-secondary-btn"
            onClick={
              closeEditor
            }
          >
            Cancel
          </button>

          <button
            className="lap-primary-btn"
            disabled={
              saving
            }
            onClick={
              saveTest
            }
          >
            {saving
              ? "Saqlanmoqda..."
              : "✓ Saqlash"}
          </button>

        </div>

      </div>


      {error && (
        <div className="lap-alert error">
          {error}
        </div>
      )}

      {success && (
        <div className="lap-alert success">
          {success}
        </div>
      )}


      {/* ================================================= */}
      {/* TEST INFORMATION */}
      {/* ================================================= */}

      <div className="lap-editor-grid">

        <section className="lap-card">

          <div className="lap-card-header">

            <div>
              <span>
                TEST INFORMATION
              </span>

              <h2>
                Asosiy ma'lumotlar
              </h2>
            </div>

            <div className="lap-step">
              01
            </div>

          </div>


          <div className="lap-form-grid">

            <div className="lap-field full">

              <label>
                Test nomi
              </label>

              <input
                type="text"
                value={
                  test?.title ||
                  ""
                }
                onChange={(
                  event
                ) =>
                  updateTestField(
                    "title",
                    event.target.value
                  )
                }
                placeholder="IELTS Listening Test 1"
              />

            </div>


            <div className="lap-field full">

              <label>
                Description
              </label>

              <textarea
                rows="4"
                value={
                  test?.description ||
                  ""
                }
                onChange={(
                  event
                ) =>
                  updateTestField(
                    "description",
                    event.target.value
                  )
                }
                placeholder="Full IELTS Listening practice test..."
              />

            </div>


            <div className="lap-field">

              <label>
                Duration
              </label>

              <div className="lap-readonly-field">
                <strong>
                  40
                </strong>

                <span>
                  minutes
                </span>
              </div>

            </div>


            <div className="lap-field">

              <label>
                Status
              </label>

              <label className="lap-switch-row">

                <input
                  type="checkbox"
                  checked={
                    Boolean(
                      test?.is_published
                    )
                  }
                  onChange={(
                    event
                  ) =>
                    updateTestField(
                      "is_published",
                      event.target.checked
                    )
                  }
                />

                <span className="lap-switch" />

                <span>
                  {test?.is_published
                    ? "Published"
                    : "Draft"}
                </span>

              </label>

            </div>

          </div>

        </section>


        {/* ================================================= */}
        {/* AUDIO */}
        {/* ================================================= */}

        <section className="lap-card lap-audio-card">

          <div className="lap-card-header">

            <div>
              <span>
                AUDIO
              </span>

              <h2>
                Listening audio
              </h2>
            </div>

            <div className="lap-step">
              02
            </div>

          </div>


          <div className="lap-audio-box">

            <div className="lap-big-audio-icon">
              🎧
            </div>

            <div className="lap-audio-info">

              <strong>
                Bitta umumiy audio
              </strong>

              <p>
                Bu audio Section 1,
                2, 3 va 4 uchun
                ishlatiladi.
              </p>

              {test?.audio_url && (
                <audio
                  controls
                  src={
                    test.audio_url
                  }
                />
              )}

            </div>

          </div>


          <label className="lap-upload">

            <input
              type="file"
              accept=".mp3,.wav,.m4a,.ogg,audio/*"
              onChange={(
                event
              ) => {
                const file =
                  event.target
                    .files?.[0] ||
                  null;

                setAudioFile(
                  file
                );
              }}
            />

            <div className="lap-upload-icon">
              ↑
            </div>

            <div>

              <strong>
                {audioFile
                  ? audioFile.name
                  : test?.audio_url
                    ? "Yangi audio tanlash"
                    : "Audio fayl tanlang"}
              </strong>

              <span>
                MP3, WAV, M4A yoki OGG
              </span>

            </div>

          </label>

        </section>

      </div>


      {/* ================================================= */}
      {/* SECTIONS */}
      {/* ================================================= */}

      <section className="lap-card lap-sections-card">

        <div className="lap-card-header">

          <div>
            <span>
              TEST STRUCTURE
            </span>

            <h2>
              Listening Sections
            </h2>

            <p className="lap-muted">
              IELTS Listening odatda
              4 ta sectiondan iborat.
            </p>
          </div>

          <div className="lap-summary">

            <div>
              <strong>
                {totalQuestions}
              </strong>

              <span>
                Questions
              </span>
            </div>

            <div>
              <strong>
                4
              </strong>

              <span>
                Sections
              </span>
            </div>

          </div>

        </div>


        {/* SECTION TABS */}

        <div className="lap-section-tabs">

          {DEFAULT_SECTIONS.map(
            (number) => {
              const section =
                sections.find(
                  (
                    item
                  ) =>
                    item.number ===
                    number
                );

              const questionCount =
                section?.question_groups?.reduce(
                  (
                    total,
                    group
                  ) =>
                    total +
                    group.questions.length,
                  0
                ) ||
                0;

              return (
                <button
                  type="button"
                  key={
                    number
                  }
                  className={`lap-section-tab ${
                    activeSection ===
                    number
                      ? "active"
                      : ""
                  }`}
                  onClick={() =>
                    setActiveSection(
                      number
                    )
                  }
                >

                  <span className="lap-tab-number">
                    {number}
                  </span>

                  <span className="lap-tab-content">

                    <strong>
                      Section{" "}
                      {number}
                    </strong>

                    <small>
                      {questionCount}{" "}
                      questions
                    </small>

                  </span>

                </button>
              );
            }
          )}

        </div>


        {/* ACTIVE SECTION */}

        {activeSectionData && (
          <div className="lap-section-editor">

            <div className="lap-section-info">

              <div className="lap-section-number-large">
                {activeSection}
              </div>

              <div className="lap-section-fields">

                <div className="lap-field">

                  <label>
                    Section title
                  </label>

                  <input
                    value={
                      activeSectionData.title
                    }
                    onChange={(
                      event
                    ) =>
                      updateSection(
                        activeSection,
                        "title",
                        event.target.value
                      )
                    }
                    placeholder={`Section ${activeSection}`}
                  />

                </div>


                <div className="lap-field">

                  <label>
                    Instructions
                  </label>

                  <textarea
                    rows="3"
                    value={
                      activeSectionData.instructions
                    }
                    onChange={(
                      event
                    ) =>
                      updateSection(
                        activeSection,
                        "instructions",
                        event.target.value
                      )
                    }
                    placeholder="Listen and answer questions..."
                  />

                </div>

              </div>

            </div>

            <div className="lap-json-bar">
              <div>
                <strong>JSON orqali savollar yuklash</strong>
                <span>Fayl yoki matn orqali; inputlar avtomatik to‘ldiriladi.</span>
              </div>
              <button type="button" className="lap-add-btn" onClick={() => setJsonOpen((v) => !v)}>
                {jsonOpen ? "Yopish" : "📥 JSON yuklash"}
              </button>
            </div>
            
            {jsonOpen && (
              <div className="lap-json-box">
                <div className="lap-btn-row">
                  <label className="lap-small-add lap-file-btn">
                    📁 .json fayl tanlash
                    <input type="file" accept=".json,application/json" hidden onChange={onJsonFile} />
                  </label>
                  <button type="button" className="lap-small-add" onClick={() => { setJsonText(SAMPLE_JSON); setJsonError(""); }}>
                    Namuna qo‘yish
                  </button>
                </div>
            
                <textarea
                  rows={12}
                  spellCheck={false}
                  value={jsonText}
                  onChange={(e) => { setJsonText(e.target.value); setJsonError(""); }}
                  placeholder="Yoki JSON matnini shu yerga joylang…"
                />
            
                {jsonError && <div className="lap-alert error">{jsonError}</div>}
            
                <button
                  type="button"
                  className="lap-primary-btn"
                  disabled={!jsonText.trim()}
                  onClick={() => importQuestionsJson(jsonText)}
                >
                  Inputlarga joylash
                </button>
              </div>
            )}


            {/* GROUPS */}

            <div className="lap-groups-header">

              <div>

                <span>
                  QUESTION GROUPS
                </span>

                <h3>
                  Savol bloklari
                </h3>

              </div>

              <button
                type="button"
                className="lap-add-btn"
                onClick={
                  addGroup
                }
              >
                + Question Group
              </button>

            </div>


            {activeSectionData.question_groups.length ===
            0 ? (
              <div className="lap-no-groups">

                <div>
                  +
                </div>

                <h3>
                  Hali question group yo'q
                </h3>

                <p>
                  Savollarni boshlash
                  uchun question group
                  qo'shing.
                </p>

                <button
                  className="lap-primary-btn"
                  onClick={
                    addGroup
                  }
                >
                  + Group qo'shish
                </button>

              </div>
            ) : (
              <div className="lap-groups">

                {activeSectionData.question_groups.map(
                  (
                    group,
                    groupIndex
                  ) => (
                    <div
                      className="lap-group-card"
                      key={
                        group.id ||
                        `group-${groupIndex}`
                      }
                    >

                      {/* GROUP HEADER */}

                      <div className="lap-group-top">

                        <div className="lap-group-number">
                          {groupIndex +
                            1}
                        </div>

                        <div className="lap-group-title">

                          <input
                            value={
                              group.title
                            }
                            onChange={(
                              event
                            ) =>
                              updateGroup(
                                groupIndex,
                                "title",
                                event.target.value
                              )
                            }
                            placeholder="Questions 1-10"
                          />

                          <span>
                            Group{" "}
                            {groupIndex +
                              1}
                          </span>

                        </div>


                        <div className="lap-group-type">

                          <select
                            value={
                              group.question_type
                            }
                            onChange={(
                              event
                            ) =>
                              updateGroup(
                                groupIndex,
                                "question_type",
                                event.target.value
                              )
                            }
                          >
                            {QUESTION_TYPES.map(
                              (
                                type
                              ) => (
                                <option
                                  key={
                                    type.value
                                  }
                                  value={
                                    type.value
                                  }
                                >
                                  {
                                    type.label
                                  }
                                </option>
                              )
                            )}
                          </select>

                        </div>


                        <button
                          type="button"
                          className="lap-icon-delete"
                          onClick={() =>
                            removeGroup(
                              groupIndex
                            )
                          }
                        >
                          🗑
                        </button>

                      </div>


                      {/* GROUP INSTRUCTIONS */}

                      <div className="lap-group-instructions">

                        <div className="lap-field">

                          <label>
                            Instructions
                          </label>

                          <textarea
                            rows="2"
                            value={
                              group.instructions
                            }
                            onChange={(
                              event
                            ) =>
                              updateGroup(
                                groupIndex,
                                "instructions",
                                event.target.value
                              )
                            }
                            placeholder="Choose the correct answer, A, B or C."
                          />

                        </div>

                      </div>

                      <div className="lap-group-instructions">
                        <div className="lap-field">
                          <label>Sarlavha (ixtiyoriy, test sahifasida bold chiqadi)</label>
                          <input
                            value={group.heading || ""}
                            onChange={(e) => updateGroup(groupIndex, "heading", e.target.value)}
                            placeholder="Harbour Service"
                          />
                        </div>
                      </div>

                      {group.question_type === "table_completion" && (
                        <div className="lap-group-instructions">
                          <div className="lap-field">
                            <label>Jadval (ixtiyoriy). Har qator = jadval qatori, katakchalar | bilan ajratiladi. Birinchi qator = sarlavha. Bo'sh joy: ____</label>
                            <textarea
                              rows="6"
                              spellCheck={false}
                              value={group.table_text || ""}
                              onChange={(e) => updateGroup(groupIndex, "table_text", e.target.value)}
                              placeholder={"Name | Price | Notes\nTour A | £____ | Includes ____\nTour B | £20 | ____"}
                            />
                            <small>
                              Bo'sh joylar: <b>{countBlanks(textToTable(group.table_text))}</b> ta, savollar: <b>{group.questions.length}</b> ta
                            </small>
                            <button type="button" className="lap-small-add" onClick={() => syncTableQuestions(groupIndex)}>
                              Savollarni moslash
                            </button>
                          </div>
                        </div>
                      )}

                      <div className="lap-group-image">
                        <label>Rasm (ixtiyoriy — Map / Plan uchun)</label>
                      
                        {group.image && (
                            <img
                              src={
                                group.image.startsWith("http")
                                  ? group.image
                                  : `${api.defaults.baseURL.replace(/\/api\/?$/, "")}/media/${group.image}`
                              }
                              alt="Group"
                            />
                          )}
                      
                        <div className="lap-btn-row">
                          <label className="lap-small-add lap-file-btn">
                            {group.image ? "Rasmni almashtirish" : "📷 Rasm yuklash"}
                            <input
                              type="file"
                              accept="image/*"
                              hidden
                              onChange={(e) => {
                                uploadGroupImage(groupIndex, e.target.files?.[0]);
                                e.target.value = "";
                              }}
                            />
                          </label>
                      
                          {group.image && (
                            <button type="button" className="lap-question-delete" onClick={() => updateGroup(groupIndex, "image", null)}>
                              Rasmni olib tashlash
                            </button>
                          )}
                        </div>
                      </div>


                      {/* QUESTIONS */}

                      <div className="lap-questions-header">

                        <div>

                          <span>
                            QUESTIONS
                          </span>

                          <strong>
                            {
                              group.questions.length
                            }
                          </strong>

                        </div>

                        <button
                          type="button"
                          className="lap-small-add"
                          onClick={() =>
                            addQuestion(
                              groupIndex
                            )
                          }
                        >
                          + Question
                        </button>

                      </div>


                      <div className="lap-questions">

                        {group.questions.map(
                          (
                            question,
                            questionIndex
                          ) => (
                            <div
                              className="lap-question-card"
                              key={
                                question.id ||
                                `question-${groupIndex}-${questionIndex}`
                              }
                            >

                              <div className="lap-question-head">

                                <div className="lap-question-num">
                                  {
                                    question.number
                                  }
                                </div>

                                <div>

                                  <span>
                                    Question{" "}
                                    {
                                      question.number
                                    }
                                  </span>

                                  <strong>
                                    {
                                      group.question_type
                                    }
                                  </strong>

                                </div>


                                <button
                                  type="button"
                                  className="lap-question-delete"
                                  onClick={() =>
                                    removeQuestion(
                                      groupIndex,
                                      questionIndex
                                    )
                                  }
                                >
                                  Remove
                                </button>

                              </div>
                              {INLINE_TYPES.includes(group.question_type) && (
                                <>
                                  <div className="lap-field full">
                                    <label>Bo'lim nomi (ixtiyoriy: Room Setup, Client Details...)</label>
                                    <input
                                      value={question.subheading || ""}
                                      onChange={(e) => updateQuestion(groupIndex, questionIndex, "subheading", e.target.value)}
                                      placeholder="Faqat yangi bo'lim boshlanadigan savolga yozing"
                                    />
                                  </div>
                              
                                  <div className="lap-field full">
                                    <label>Savoldan OLDIN javobsiz qatorlar (ixtiyoriy, har biri yangi qatorda; ikkinchi daraja uchun &gt; bilan boshlang)</label>
                                    <textarea
                                      rows="2"
                                      value={question.pre_text || ""}
                                      onChange={(e) => updateQuestion(groupIndex, questionIndex, "pre_text", e.target.value)}
                                      placeholder="Expected Number of Guests: 35"
                                    />
                                  </div>
                              
                                  <div className="lap-field full">
                                    <label>Savoldan KEYIN javobsiz qatorlar (ixtiyoriy)</label>
                                    <textarea
                                      rows="2"
                                      value={question.post_text || ""}
                                      onChange={(e) => updateQuestion(groupIndex, questionIndex, "post_text", e.target.value)}
                                      placeholder={"Type of Meal: Cold Buffet\nSelected Buffet Package: £20 per head"}
                                    />
                                  </div>
                                </>
                              )}


                              <div className="lap-question-body">

                                <div className="lap-field full">

                                  <label>
                                    Savol / prompt
                                  </label>

                                  <textarea
                                    rows="3"
                                    value={
                                      question.prompt
                                    }
                                    onChange={(
                                      event
                                    ) =>
                                      updateQuestion(
                                        groupIndex,
                                        questionIndex,
                                        "prompt",
                                        event.target.value
                                      )
                                    }
                                    placeholder="Enter the question..."
                                  />

                                </div>


                                {/* OPTIONS */}

                                {CHOICE_TYPES.includes(group.question_type) && (
                                  <div className="lap-options-area">
                                
                                    <div className="lap-options-header">
                                      <label>Options</label>
                                
                                      <div className="lap-btn-row">
                                
                                        {question.options.length === 0 && (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              updateQuestion(
                                                groupIndex,
                                                questionIndex,
                                                "options",
                                                ["", "", ""]
                                              )
                                            }
                                          >
                                            A–C tayyor
                                          </button>
                                        )}
                                
                                        <button
                                          type="button"
                                          onClick={() =>
                                            addOption(groupIndex, questionIndex)
                                          }
                                        >
                                          + Option
                                        </button>
                                
                                        {group.questions.length > 1 &&
                                          question.options.length > 0 && (
                                            <button
                                              type="button"
                                              onClick={() =>
                                                copyOptionsToGroup(
                                                  groupIndex,
                                                  questionIndex
                                                )
                                              }
                                            >
                                              Hammasiga nusxalash
                                            </button>
                                          )}
                                
                                      </div>
                                    </div>
                                
                                    {question.options.length === 0 ? (
                                      <div className="lap-no-options">
                                        Variant qo'shilmagan.
                                      </div>
                                    ) : (
                                      <div className="lap-options">
                                
                                        {question.options.map((option, optionIndex) => (
                                          <div
                                            className="lap-option-row"
                                            key={optionIndex}
                                          >
                                
                                            <span>
                                              {String.fromCharCode(65 + optionIndex)}
                                            </span>
                                
                                            <input
                                              value={option}
                                              onChange={(event) =>
                                                updateOption(
                                                  groupIndex,
                                                  questionIndex,
                                                  optionIndex,
                                                  event.target.value
                                                )
                                              }
                                              placeholder={`Option ${String.fromCharCode(
                                                65 + optionIndex
                                              )}`}
                                            />
                                
                                            <button
                                              type="button"
                                              onClick={() =>
                                                removeOption(
                                                  groupIndex,
                                                  questionIndex,
                                                  optionIndex
                                                )
                                              }
                                            >
                                              ✕
                                            </button>
                                
                                          </div>
                                        ))}
                                
                                      </div>
                                    )}
                                
                                  </div>
                                )}


                                {/* CORRECT ANSWER */}

                                <div className="lap-answer-grid">

                                  <div className="lap-field">

                                    <label>
                                      Correct answer
                                    </label>

                                   <input
                                    value={
                                      Array.isArray(question.correct_answer)
                                        ? question.correct_answer.join(group.question_type === "multiple_answer" ? ", " : " / ")
                                        : question.correct_answer
                                    }
                                    onChange={(event) =>
                                      updateQuestion(groupIndex, questionIndex, "correct_answer", event.target.value)
                                    }
                                    placeholder={
                                      group.question_type === "multiple_answer"
                                        ? "A, C"
                                        : CHOICE_TYPES.includes(group.question_type)
                                          ? "A"
                                          : "answer / alternative"
                                    }
                                  />

                                    <small>
                                      Multiple answer uchun:
                                      <b>
                                        A, C
                                      </b>
                                    </small>

                                  </div>


                                  <div className="lap-field">

                                    <label>
                                      Points
                                    </label>

                                    <input
                                      type="number"
                                      min="1"
                                      value={
                                        question.points
                                      }
                                      onChange={(
                                        event
                                      ) =>
                                        updateQuestion(
                                          groupIndex,
                                          questionIndex,
                                          "points",
                                          Number(
                                            event.target.value
                                          )
                                        )
                                      }
                                    />

                                  </div>

                                </div>


                                <div className="lap-field full">

                                  <label>
                                    Explanation
                                  </label>

                                  <textarea
                                    rows="2"
                                    value={
                                      question.explanation
                                    }
                                    onChange={(
                                      event
                                    ) =>
                                      updateQuestion(
                                        groupIndex,
                                        questionIndex,
                                        "explanation",
                                        event.target.value
                                      )
                                    }
                                    placeholder="Why is this answer correct?"
                                  />

                                </div>

                              </div>

                            </div>
                          )
                        )}

                      </div>

                    </div>
                  )
                )}

              </div>
            )}

          </div>
        )}

      </section>


      {/* ================================================= */}
      {/* BOTTOM SAVE */}
      {/* ================================================= */}

      <div className="lap-bottom-save">

        <div>

          <strong>
            {totalQuestions}
          </strong>

          <span>
            ta savol
          </span>

        </div>

        <div>

          <button
            className="lap-secondary-btn"
            onClick={
              closeEditor
            }
          >
            Cancel
          </button>

          <button
            className="lap-primary-btn"
            disabled={
              saving
            }
            onClick={
              saveTest
            }
          >
            {saving
              ? "Saqlanmoqda..."
              : "✓ Listening testni saqlash"}
          </button>

        </div>

      </div>

    </div>
  );
}
