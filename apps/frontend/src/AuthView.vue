<script setup>
import { ref } from 'vue'
import { api } from './api.js'

const mode = ref('login') // 'login' | 'register'
const username = ref('')
const password = ref('')
const error = ref('')
const busy = ref(false)

const emit = defineEmits(['auth']) // ({ token, user })

const title = ref('Вход')

function toggleMode() {
  mode.value = mode.value === 'login' ? 'register' : 'login'
  error.value = ''
  title.value = mode.value === 'login' ? 'Вход' : 'Регистрация'
}

async function submit() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    const fn = mode.value === 'login' ? api.login : api.register
    const data = await fn(username.value.trim(), password.value)
    emit('auth', data)
  } catch (e) {
    error.value = (mode.value === 'login' ? 'Не войти: ' : 'Не зарегистрироваться: ') + e.message
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="mx-auto max-w-sm px-4 py-16">
    <h1 class="mb-6 text-center text-2xl font-semibold tracking-tight">{{ title }}</h1>

    <p v-if="error" class="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
      {{ error }}
    </p>

    <form @submit.prevent="submit" class="space-y-3">
      <input v-model="username" autocomplete="username" required
             class="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 outline-none
                    placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200
                    dark:border-slate-800 dark:bg-slate-900 dark:focus:ring-indigo-900/40"
             placeholder="Имя пользователя">

      <input v-model="password" type="password" autocomplete="current-password" required
             class="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 outline-none
                    placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200
                    dark:border-slate-800 dark:bg-slate-900 dark:focus:ring-indigo-900/40"
             :placeholder="mode === 'register' ? 'Пароль (минимум 6 символов)' : 'Пароль'">

      <button type="submit" :disabled="busy"
              class="w-full rounded-xl bg-indigo-600 px-4 py-3 font-medium text-white transition
                     hover:bg-indigo-500 disabled:opacity-40 disabled:hover:bg-indigo-600">
        {{ mode === 'login' ? 'Войти' : 'Зарегистрироваться' }}
      </button>
    </form>

    <p class="mt-4 text-center text-sm text-slate-500">
      {{ mode === 'login' ? 'Нет аккаунта?' : 'Уже есть аккаунт?' }}
      <button @click="toggleMode" class="font-medium text-indigo-600 hover:underline dark:text-indigo-400">
        {{ mode === 'login' ? 'Зарегистрироваться' : 'Войти' }}
      </button>
    </p>
  </div>
</template>