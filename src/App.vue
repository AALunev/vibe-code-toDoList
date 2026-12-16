<script setup>
import { ref, computed, watch } from 'vue'

const ITEMS_KEY = 'vue-todo:items'
const THEME_KEY = 'vue-todo:dark'
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2))
const load = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback } catch { return fallback } }

const todos   = ref(load(ITEMS_KEY, []))
const newTodo = ref('')
const filter  = ref('all')
const editing = ref(null)
const editText = ref('')
const isDark  = ref(load(THEME_KEY, false))

const filters = [
  { key: 'all', label: 'Все' },
  { key: 'active', label: 'Активные' },
  { key: 'done', label: 'Выполненные' },
]

const filtered = computed(() => todos.value.filter(t =>
  filter.value === 'active' ? !t.done : filter.value === 'done' ? t.done : true
))
const remaining = computed(() => todos.value.filter(t => !t.done).length)
const doneCount = computed(() => todos.value.length - remaining.value)

function addTodo() {
  const text = newTodo.value.trim()
  if (!text) return
  todos.value.unshift({ id: uid(), text, done: false })
  newTodo.value = ''
}
const toggle = (todo) => (todo.done = !todo.done)
const remove = (todo) => (todos.value = todos.value.filter(t => t.id !== todo.id))
const clearDone = () => (todos.value = todos.value.filter(t => !t.done))
const startEdit = (todo) => { editing.value = todo.id; editText.value = todo.text }
function save(todo) {
  const text = editText.value.trim()
  if (text) todo.text = text
  editing.value = null
}
const toggleTheme = () => (isDark.value = !isDark.value)

watch(todos, v => localStorage.setItem(ITEMS_KEY, JSON.stringify(v)), { deep: true })
watch(isDark, v => {
  document.documentElement.classList.toggle('dark', v)
  localStorage.setItem(THEME_KEY, JSON.stringify(v))
}, { immediate: true })
</script>

<template>
  <div class="mx-auto max-w-xl px-4 py-10">
    <!-- Заголовок -->
    <header class="mb-6 flex items-center justify-between">
      <h1 class="text-2xl font-semibold tracking-tight">Мои задачи</h1>
      <button @click="toggleTheme" title="Сменить тему"
              class="rounded-lg bg-white px-3 py-2 shadow-sm transition hover:shadow dark:bg-slate-900">
        {{ isDark ? '🌙' : '☀️' }}
      </button>
    </header>

    <!-- Добавление -->
    <form @submit.prevent="addTodo" class="mb-4 flex gap-2">
      <input v-model="newTodo" autofocus
             class="flex-1 rounded-xl border border-slate-200 bg-white px-4 py-3 outline-none
                    placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200
                    dark:border-slate-800 dark:bg-slate-900 dark:focus:ring-indigo-900/40"
             placeholder="Что нужно сделать?">
      <button type="submit" :disabled="!newTodo.trim()"
              class="rounded-xl bg-indigo-600 px-4 py-3 font-medium text-white transition
                     hover:bg-indigo-500 disabled:opacity-40 disabled:hover:bg-indigo-600">
        Добавить
      </button>
    </form>

    <!-- Список -->
    <ul class="space-y-2">
      <li v-for="todo in filtered" :key="todo.id"
          class="group flex items-center gap-3 rounded-xl bg-white px-4 py-3 shadow-sm dark:bg-slate-900">
        <input type="checkbox" :checked="todo.done" @change="toggle(todo)"
               class="h-5 w-5 shrink-0 cursor-pointer rounded accent-indigo-600">

        <input v-if="editing === todo.id" v-model="editText"
               @keyup.enter="save(todo)" @keyup.esc="editing = null" @blur="save(todo)"
               class="flex-1 rounded bg-slate-50 px-2 py-1 outline-none ring-2 ring-indigo-500 dark:bg-slate-800">

        <span v-else @dblclick="startEdit(todo)"
              class="flex-1 break-words transition"
              :class="todo.done && 'text-slate-400 line-through dark:text-slate-500'">
          {{ todo.text }}
        </span>

        <button @click="remove(todo)" title="Удалить"
                class="shrink-0 rounded-lg px-2 py-1 text-slate-400 opacity-0 transition
                       hover:bg-red-50 hover:text-red-600 group-hover:opacity-100 dark:hover:bg-red-950">
          ✕
        </button>
      </li>
    </ul>

    <p v-if="!filtered.length" class="rounded-xl bg-white px-4 py-8 text-center text-slate-400 dark:bg-slate-900">
      {{ todos.length ? 'Здесь ничего нет 🎉' : 'Список пуст — добавьте первую задачу' }}
    </p>

    <!-- Низ -->
    <footer v-if="todos.length" class="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-slate-500">
      <span>{{ remaining }} из {{ todos.length }} осталось</span>

      <div class="flex gap-1 rounded-lg bg-white p-1 shadow-sm dark:bg-slate-900">
        <button v-for="f in filters" :key="f.key" @click="filter = f.key"
                class="rounded-md px-3 py-1 transition"
                :class="filter === f.key ? 'bg-indigo-600 text-white' : 'hover:bg-slate-100 dark:hover:bg-slate-800'">
          {{ f.label }}
        </button>
      </div>

      <button @click="clearDone" :disabled="!doneCount"
              class="rounded-lg px-2 py-1 transition hover:text-red-600 disabled:opacity-40">
        Очистить выполненные
      </button>
    </footer>
  </div>
</template>