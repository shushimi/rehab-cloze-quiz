(function () {
  "use strict";

  var STORAGE_KEY = "rehabClozeQuiz.wrongIds.v1";
  var DATA_FILES = ["questions.json", "pastExam.json"];

  var state = {
    allQuestions: [],
    chapters: [],
    queue: [],
    current: null,
    index: 0,
    correctCount: 0,
    wrongEntries: [],
    answered: false,
    shuffle: true
  };

  var els = {};

  function $(id) { return document.getElementById(id); }

  function normalize(str) {
    if (!str) return "";
    return String(str)
      .trim()
      .replace(/\s+/g, "")
      .replace(/[，,、]/g, "")
      .replace(/[．.]/g, "")
      .replace(/[〜~]/g, "~")
      .replace(/[ー－―]/g, "-")
      .toLowerCase();
  }

  function shuffleArray(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = a[i];
      a[i] = a[j];
      a[j] = tmp;
    }
    return a;
  }

  function getWrongIds() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch (e) {
      return [];
    }
  }

  function saveWrongIds(ids) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
    } catch (e) { /* ignore */ }
  }

  function addWrongId(id) {
    var ids = getWrongIds();
    if (ids.indexOf(id) === -1) {
      ids.push(id);
      saveWrongIds(ids);
    }
  }

  function removeWrongId(id) {
    var ids = getWrongIds().filter(function (x) { return x !== id; });
    saveWrongIds(ids);
  }

  function init() {
    els.setupScreen = $("setup-screen");
    els.quizScreen = $("quiz-screen");
    els.resultScreen = $("result-screen");
    els.chapterList = $("chapter-list");
    els.selectAllBtn = $("select-all-btn");
    els.selectNoneBtn = $("select-none-btn");
    els.shuffleCheckbox = $("shuffle-checkbox");
    els.startBtn = $("start-btn");
    els.setupError = $("setup-error");

    els.progressFill = $("progress-bar-fill");
    els.progressLabel = $("progress-label");
    els.qChapter = $("q-chapter");
    els.qMetaDetail = $("q-meta-detail");
    els.qSentence = $("q-sentence");
    els.answerForm = $("answer-form");
    els.answerInput = $("answer-input");
    els.choicesContainer = $("choices-container");
    els.feedback = $("feedback");
    els.feedbackResult = $("feedback-result");
    els.feedbackAnswer = $("feedback-answer");
    els.nextBtn = $("next-btn");
    els.giveupBtn = $("giveup-btn");

    els.resultScore = $("result-score");
    els.wrongList = $("wrong-list");
    els.retryWrongBtn = $("retry-wrong-btn");
    els.restartBtn = $("restart-btn");

    Promise.all(
      DATA_FILES.map(function (file) {
        return fetch(file).then(function (res) { return res.json(); });
      })
    )
      .then(function (results) {
        state.allQuestions = results[0].concat(results[1]);
        state.chapters = uniqueChapters(state.allQuestions);
        renderChapterList();
      })
      .catch(function (err) {
        els.setupError.textContent = "問題データの読み込みに失敗しました。";
        console.error(err);
      });

    els.selectAllBtn.addEventListener("click", function () { setAllChecked(true); });
    els.selectNoneBtn.addEventListener("click", function () { setAllChecked(false); });
    els.startBtn.addEventListener("click", handleStart);
    els.answerForm.addEventListener("submit", handleSubmitAnswer);
    els.nextBtn.addEventListener("click", handleNext);
    els.giveupBtn.addEventListener("click", handleGiveUp);
    els.retryWrongBtn.addEventListener("click", handleRetryWrong);
    els.restartBtn.addEventListener("click", handleRestart);
  }

  function uniqueChapters(data) {
    var seen = [];
    data.forEach(function (q) {
      if (seen.indexOf(q.chapter) === -1) seen.push(q.chapter);
    });
    return seen;
  }

  function renderChapterList() {
    els.chapterList.innerHTML = "";
    state.chapters.forEach(function (chapter) {
      var count = state.allQuestions.filter(function (q) { return q.chapter === chapter; }).length;
      var label = document.createElement("label");
      var input = document.createElement("input");
      input.type = "checkbox";
      input.checked = true;
      input.value = chapter;
      var span = document.createElement("span");
      span.textContent = chapter;
      var countSpan = document.createElement("span");
      countSpan.className = "chapter-count";
      countSpan.textContent = count + "問";
      label.appendChild(input);
      label.appendChild(span);
      label.appendChild(countSpan);
      els.chapterList.appendChild(label);
    });
  }

  function setAllChecked(value) {
    var boxes = els.chapterList.querySelectorAll("input[type=checkbox]");
    boxes.forEach(function (b) { b.checked = value; });
  }

  function getSelectedChapters() {
    var boxes = els.chapterList.querySelectorAll("input[type=checkbox]:checked");
    return Array.prototype.map.call(boxes, function (b) { return b.value; });
  }

  function handleStart() {
    var selected = getSelectedChapters();
    if (selected.length === 0) {
      els.setupError.textContent = "1つ以上の章を選択してください。";
      return;
    }
    els.setupError.textContent = "";
    state.shuffle = els.shuffleCheckbox.checked;

    var pool = state.allQuestions.filter(function (q) {
      return selected.indexOf(q.chapter) !== -1;
    });
    startQuiz(pool);
  }

  function startQuiz(pool) {
    state.queue = state.shuffle ? shuffleArray(pool) : pool.slice();
    state.index = 0;
    state.correctCount = 0;
    state.wrongEntries = [];
    show(els.quizScreen);
    hide(els.setupScreen);
    hide(els.resultScreen);
    renderQuestion();
  }

  function isMcq(q) { return q.type === "mcq"; }

  function renderQuestion() {
    state.answered = false;
    state.current = state.queue[state.index];
    els.feedback.classList.add("hidden");
    els.answerInput.value = "";
    els.choicesContainer.innerHTML = "";

    var q = state.current;
    els.qChapter.textContent = q.chapter;

    if (isMcq(q)) {
      els.qMetaDetail.textContent = q.section;
      els.qSentence.textContent = q.question;
      hide(els.answerForm);
      show(els.choicesContainer);
      renderChoices(q);
    } else {
      els.qMetaDetail.textContent = (q.section || "") + " ／ p." + q.page;
      els.qSentence.textContent = q.sentence;
      show(els.answerForm);
      hide(els.choicesContainer);
      els.answerInput.disabled = false;
      els.answerForm.querySelector("button").disabled = false;
    }
    els.giveupBtn.classList.remove("hidden");

    var pct = Math.round((state.index / state.queue.length) * 100);
    els.progressFill.style.width = pct + "%";
    els.progressLabel.textContent = (state.index + 1) + " / " + state.queue.length;

    if (!isMcq(q)) {
      setTimeout(function () { els.answerInput.focus(); }, 50);
    }
  }

  function renderChoices(q) {
    q.choices.forEach(function (choiceText, i) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "choice-btn";
      btn.textContent = (i + 1) + ". " + choiceText;
      btn.addEventListener("click", function () { handleChoiceClick(i); });
      els.choicesContainer.appendChild(btn);
    });
  }

  function handleChoiceClick(selectedIndex) {
    if (state.answered) return;
    judge(selectedIndex === state.current.answerIndex, false, selectedIndex);
  }

  function isCorrect(userInput, question) {
    var norm = normalize(userInput);
    if (!norm) return false;
    var candidates = [question.answer].concat(question.acceptable || []);
    return candidates.some(function (c) { return normalize(c) === norm; });
  }

  function handleSubmitAnswer(e) {
    e.preventDefault();
    if (state.answered) return;
    judge(isCorrect(els.answerInput.value, state.current));
  }

  function handleGiveUp() {
    if (state.answered) return;
    judge(false, true);
  }

  function judge(correct, gaveUp, selectedIndex) {
    state.answered = true;
    var q = state.current;

    if (isMcq(q)) {
      var buttons = els.choicesContainer.querySelectorAll(".choice-btn");
      buttons.forEach(function (btn, i) {
        btn.disabled = true;
        if (i === q.answerIndex) btn.classList.add("correct");
        if (typeof selectedIndex === "number" && i === selectedIndex && i !== q.answerIndex) {
          btn.classList.add("incorrect");
        }
      });
    } else {
      els.answerInput.disabled = true;
      els.answerForm.querySelector("button").disabled = true;
    }

    els.giveupBtn.classList.add("hidden");
    els.feedback.classList.remove("hidden");

    if (correct) {
      state.correctCount++;
      removeWrongId(q.id);
      els.feedbackResult.textContent = "正解！";
      els.feedbackResult.className = "feedback-result correct";
    } else {
      state.wrongEntries.push(q);
      addWrongId(q.id);
      els.feedbackResult.textContent = gaveUp ? "答えを確認しましょう" : "不正解";
      els.feedbackResult.className = "feedback-result incorrect";
    }

    if (isMcq(q)) {
      els.feedbackAnswer.textContent =
        "正答：" + (q.answerIndex + 1) + ". " + q.choices[q.answerIndex] + "（" + q.section + "）";
    } else {
      els.feedbackAnswer.textContent = "正答：" + q.answer + "（p." + q.page + " " + q.section + "）";
    }
  }

  function handleNext() {
    state.index++;
    if (state.index >= state.queue.length) {
      showResult();
    } else {
      renderQuestion();
    }
  }

  function showResult() {
    hide(els.quizScreen);
    show(els.resultScreen);
    els.resultScore.textContent =
      "結果： " + state.correctCount + " / " + state.queue.length + " 問正解";

    els.wrongList.innerHTML = "";
    if (state.wrongEntries.length === 0) {
      var p = document.createElement("p");
      p.textContent = "すべて正解でした。お疲れ様でした！";
      els.wrongList.appendChild(p);
      els.retryWrongBtn.classList.add("hidden");
    } else {
      els.retryWrongBtn.classList.remove("hidden");
      state.wrongEntries.forEach(function (q) {
        var div = document.createElement("div");
        div.className = "wrong-item";
        var meta = document.createElement("div");
        meta.className = "wi-meta";
        var sentence = document.createElement("div");
        var answer = document.createElement("div");
        answer.className = "wi-answer";

        if (isMcq(q)) {
          meta.textContent = q.chapter + " ／ " + q.section;
          sentence.textContent = q.question;
          answer.textContent = "正答：" + (q.answerIndex + 1) + ". " + q.choices[q.answerIndex];
        } else {
          meta.textContent = q.chapter + " ／ " + q.section + " ／ p." + q.page;
          sentence.textContent = q.sentence;
          answer.textContent = "正答：" + q.answer;
        }

        div.appendChild(meta);
        div.appendChild(sentence);
        div.appendChild(answer);
        els.wrongList.appendChild(div);
      });
    }
  }

  function handleRetryWrong() {
    var pool = state.wrongEntries.slice();
    startQuiz(pool);
  }

  function handleRestart() {
    hide(els.resultScreen);
    hide(els.quizScreen);
    show(els.setupScreen);
  }

  function show(el) { el.classList.remove("hidden"); }
  function hide(el) { el.classList.add("hidden"); }

  document.addEventListener("DOMContentLoaded", init);
})();
