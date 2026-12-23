const form = document.getElementById("todo-form");
const input = document.getElementById("todo-input");
const dueDateInput = document.getElementById("todo-due-date");
const list = document.getElementById("todo-list");
const statTotal = document.getElementById("stat-total");
const statActive = document.getElementById("stat-active");
const statCompleted = document.getElementById("stat-completed");
const progressBar = document.getElementById("progress-bar");
const progressFill = document.getElementById("progress-fill");
const progressLabel = document.getElementById("progress-label");
const emptyState = document.getElementById("empty-state");
const errorMessage = document.getElementById("error-message");

let todos = [];

function showError(message) {
  if (!message) {
    errorMessage.hidden = true;
    errorMessage.textContent = "";
    return;
  }
  errorMessage.hidden = false;
  errorMessage.textContent = message;
}

function updateSummary() {
  const total = todos.length;
  const completed = todos.filter((todo) => todo.completed).length;
  const active = total - completed;
  const percent = total === 0 ? 0 : Math.round((completed / total) * 100);

  statTotal.textContent = String(total);
  statActive.textContent = String(active);
  statCompleted.textContent = String(completed);
  progressFill.style.width = `${percent}%`;
  progressBar.setAttribute("aria-valuenow", String(percent));
  progressLabel.textContent = `${percent}% complete`;
  emptyState.hidden = total > 0;
}

function getTodayIso() {
  const now = new Date();
  const year = String(now.getFullYear());
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatDueDate(isoDate) {
  const match = typeof isoDate === "string" && isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return "";
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function renderTodos() {
  list.innerHTML = "";
  const todayIso = getTodayIso();

  for (const todo of todos) {
    const item = document.createElement("li");
    item.className = `todo-item${todo.completed ? " completed" : ""}`;

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.className = "todo-checkbox";
    checkbox.checked = todo.completed;
    checkbox.setAttribute("aria-label", `Mark "${todo.title}" as ${todo.completed ? "incomplete" : "complete"}`);
    checkbox.addEventListener("change", () => toggleTodo(todo.id, checkbox.checked));

    const content = document.createElement("div");
    content.className = "todo-content";

    const title = document.createElement("span");
    title.className = "todo-title";
    title.textContent = todo.title;
    content.append(title);

    if (todo.dueDate) {
      const formatted = formatDueDate(todo.dueDate);
      if (formatted) {
        const due = document.createElement("span");
        const isOverdue = !todo.completed && todo.dueDate < todayIso;
        due.className = `todo-due-date${isOverdue ? " overdue" : ""}`;
        due.textContent = isOverdue ? `Overdue · ${formatted}` : `Due ${formatted}`;
        content.append(due);
      }
    }

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "delete-btn";
    deleteBtn.textContent = "Delete";
    deleteBtn.setAttribute("aria-label", `Delete "${todo.title}"`);
    deleteBtn.addEventListener("click", () => deleteTodo(todo.id));

    item.append(checkbox, content, deleteBtn);
    list.append(item);
  }

  updateSummary();
}

async function fetchTodos() {
  try {
    const res = await fetch("/api/todos");
    if (!res.ok) throw new Error("Failed to load tasks.");
    todos = await res.json();
    showError("");
    renderTodos();
  } catch (err) {
    showError(err.message || "Could not load tasks.");
  }
}

async function addTodo(title, dueDate) {
  try {
    const res = await fetch("/api/todos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, dueDate }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Failed to add task.");
    todos.unshift(data);
    showError("");
    renderTodos();
  } catch (err) {
    showError(err.message || "Could not add task.");
  }
}

async function toggleTodo(id, completed) {
  try {
    const res = await fetch(`/api/todos/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ completed }),
    });
    if (!res.ok) throw new Error("Failed to update task.");
    const updated = await res.json();
    todos = todos.map((todo) => (todo.id === id ? updated : todo));
    showError("");
    renderTodos();
  } catch (err) {
    showError(err.message || "Could not update task.");
    renderTodos();
  }
}

async function deleteTodo(id) {
  try {
    const res = await fetch(`/api/todos/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (!res.ok) throw new Error("Failed to delete task.");
    todos = todos.filter((todo) => todo.id !== id);
    showError("");
    renderTodos();
  } catch (err) {
    showError(err.message || "Could not delete task.");
  }
}

const MAX_WARNING_LENGTH = 50;
const charCounter = document.createElement("div");
charCounter.id = "char-counter";
charCounter.setAttribute("aria-live", "polite");
charCounter.style.fontSize = "0.75rem";
charCounter.style.textAlign = "right";
charCounter.style.marginTop = "-2px";
charCounter.style.fontVariantNumeric = "tabular-nums";
input.insertAdjacentElement("afterend", charCounter);

function updateCharCounter() {
  const count = input.value.length;
  const isOver = count > MAX_WARNING_LENGTH;
  charCounter.textContent = `${count} ${count === 1 ? "character" : "characters"}`;
  charCounter.style.color = isOver ? "var(--danger)" : "var(--muted)";
  charCounter.style.fontWeight = isOver ? "500" : "";
}

input.addEventListener("input", updateCharCounter);
updateCharCounter();

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const title = input.value.trim();
  const dueDate = dueDateInput.value.trim();
  if (!title) {
    showError("Please enter a task title.");
    input.focus();
    return;
  }
  if (!dueDate) {
    showError("Please select a due date.");
    dueDateInput.focus();
    return;
  }
  input.value = "";
  dueDateInput.value = "";
  updateCharCounter();
  input.focus();
  await addTodo(title, dueDate);
});

fetchTodos();
