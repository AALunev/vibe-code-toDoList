<script setup>
import { ref, onMounted } from 'vue'
import { api } from './api.js'

const emit = defineEmits(['back']) // ← К задачам

const users   = ref([])
const loading = ref(true)
const error   = ref('')
const saving  = ref(false)

// Открытая карточка редактирования: { id, username, is_admin, _password } | null
const editing = ref(null)

async function load() {
  loading.value = true
  error.value = ''
  try {
    users.value = await api.adminUsers()
  } catch (e) {
    error.value = `Не загрузить пользователей: ${e.message}`
  } finally {
    loading.value = false
  }
}

function open(u) {
  editing.value = { id: u.id, username: u.username, is_admin: !!u.is_admin, _password: '' }
}

function close() {
  editing.value = null
  error.value = ''
}

async function save() {
  if (!editing.value || saving.value) return
  saving.value = true
  error.value = ''
  try {
    const patch = {}
    const name = editing.value.username.trim()
    const target = users.value.find((u) => u.id === editing.value.id)
    if (name && name !== target.username) patch.username = name
    if (editing.value._password) patch.password = editing.value._password
    if (editing.value.is_admin !== !!target.is_admin) patch.is_admin = editing.value.is_admin

    if (Object.keys(patch).length) {
      const updated = await api.adminUpdateUser(editing.value.id, patch)
      const i = users.value.findIndex((u) => u.id === updated.id)
      if (i !== -1) users.value[i] = updated
    }
    editing.value = null
  } catch (e) {
    error.value = `Не сохранить пользователя: ${e.message}`
  } finally {
    saving.value = false
  }
}

onMounted(load)
</script>

<template>
  <div class="mx-auto max-w-xl px-4 py-10">
    <header class="mb-6 flex items-center justify-between gap-3">
      <h1 class="text-2xl font-semibold tracking-tight">Админ-панель</h1>
      <button @click="emit('back')"
              class="rounded-lg bg-white px-3 py-2 text-sm shadow-sm transition hover:shadow dark:bg-slate-900">
        ← К задачам
      </button>
    </header>

    <p v-if="error" class="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
      {{ error }}
    </p>

    <p v-if="loading" class="rounded-xl bg-white px-4 py-8 text-center text-slate-400 dark:bg-slate-900">
      Загрузка…
    </p>

    <ul v-else class="space-y-2">
      <li v-for="u in users" :key="u.id" @click="open(u)"
          class="flex cursor-pointer items-center justify-between gap-3 rounded-xl bg-white px-4 py-3 shadow-sm transition hover:ring-2 hover:ring-indigo-300 dark:bg-slate-900">
        <span class="font-medium">{{ u.username }}</span>
        <span v-if="u.is_admin" class="rounded-md bg-indigo-100 px-2 py-0.5 text-xs font-medium text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
          админ
        </span>
      </li>
    </ul>

    <p v-if="!loading && !users.length" class="rounded-xl bg-white px-4 py-8 text-center text-slate-400 dark:bg-slate-900">
      Пользователей нет
    </p>

    <!-- Карточка редактирования -->
    <div v-if="editing" class="fixed inset-0 z-10 flex items-center justify-center bg-slate-900/40 px-4"
         @click.self="close">
      <form @submit.prevent="save"
            class="w-full max-w-sm space-y-3 rounded-2xl bg-white p-6 shadow-xl dark:bg-slate-900">
        <h2 class="text-lg font-semibold">{{ editing.username }} — редактирование</h2>

        <input v-model="editing.username" placeholder="Имя пользователя"
               class="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 outline-none
                      focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200
                      dark:border-slate-800 dark:bg-slate-800 dark:focus:ring-indigo-900/40">

        <input v-model="editing._password" type="password" placeholder="Новый пароль (минимум 6 символов, пусто — не менять)"
               class="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 outline-none
                      focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200
                      dark:border-slate-800 dark:bg-slate-800 dark:focus:ring-indigo-900/40">

        <label class="flex items-center gap-2 text-sm">
          <input type="checkbox" v-model="editing.is_admin" class="h-5 w-5 rounded accent-indigo-600">
          Администратор
        </label>

        <div class="flex gap-2 pt-2">
          <button type="button" @click="close"
                  class="flex-1 rounded-xl bg-slate-100 px-4 py-2 text-sm transition hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700">
            Отмена
          </button>
          <button type="submit" :disabled="saving"
                  class="flex-1 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition
                         hover:bg-indigo-500 disabled:opacity-40">
            {{ saving ? 'Сохранение…' : 'Сохранить' }}
          </button>
        </div>
      </form>
    </div>
  </div>
</template>