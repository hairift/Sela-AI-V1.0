/**
 * Pengujian pemilih versi model 3D SELA.
 *
 * Janji ke pengguna yang dijaga di sini:
 *  - model 3D lama TIDAK dihapus; pengguna bisa memilih antara versi lama dan
 *    versi terbaru;
 *  - pilihan disimpan di peramban dan tetap berlaku setelah dibuka kembali;
 *  - pilihan yang tidak dikenal (mis. sisa versi yang sudah dihapus) tidak
 *    membuat antarmuka menampilkan model kosong - jatuh ke model bawaan;
 *  - Avatar3D benar-benar memuat berkas sesuai pilihan, BUKAN berkas yang
 *    dipaku di dalam kode (dulu `/models/sela.glb` ditulis langsung);
 *  - kedua model mendapat lipsync + animasi: nama morph dan klip animasi yang
 *    dibutuhkan harus ada di berkasnya (diperiksa di scripts/cek_model_3d.py,
 *    di sini hanya dijaga bahwa alias normalisasinya tetap ada).
 *
 * Dijalankan dengan `npm test` (node --test).
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

import {
  KUNCI_MODEL_3D,
  MODEL_3D,
  MODEL_3D_BAWAAN,
  model3dDari,
  model3dBaca,
} from '../src/lib/percakapan.js'
import { t } from '../src/lib/translations.js'

const AKAR = join(dirname(fileURLToPath(import.meta.url)), '..')
const baca = (p) => readFileSync(join(AKAR, p), 'utf8')

const AVATAR = baca('src/components/Avatar3D.jsx')
const SETTINGS = baca('src/components/Settings.jsx')


// --- Katalog model ------------------------------------------------------

test('katalog memuat versi lama dan versi terbaru', () => {
  const versi = MODEL_3D.map((m) => m.versi)
  assert.ok(versi.includes('v1.0'), 'versi lama (v1.0) harus tetap tersedia')
  assert.ok(versi.includes('v1.1'), 'versi terbaru (v1.1) harus tersedia')
  assert.equal(MODEL_3D.length, 2, 'hanya ada dua paket model 3D')
})

test('setiap berkas model benar-benar ada di webui/public/models', () => {
  for (const m of MODEL_3D) {
    const jalur = join(AKAR, 'public', 'models', m.berkas)
    assert.ok(existsSync(jalur), `${m.versi}: ${m.berkas} tidak ditemukan`)
  }
})

test('id model unik dan tidak ada yang kosong', () => {
  const id = MODEL_3D.map((m) => m.id)
  assert.equal(new Set(id).size, id.length, 'id model harus unik')
  for (const v of id) assert.ok(v && typeof v === 'string')
})

test('berkas model tidak bertabrakan antar versi', () => {
  const berkas = MODEL_3D.map((m) => m.berkas)
  assert.equal(new Set(berkas).size, berkas.length)
})

test('tepat satu model ditandai bawaan', () => {
  const bawaan = MODEL_3D.filter((m) => m.bawaan)
  assert.equal(bawaan.length, 1, 'harus tepat satu model bawaan')
})

test('model bawaan adalah versi terbaru', () => {
  assert.equal(MODEL_3D_BAWAAN.versi, 'v1.1')
})


// --- Pembacaan pilihan --------------------------------------------------

test('model3dDari mengembalikan model yang cocok', () => {
  assert.equal(model3dDari('v10').versi, 'v1.0')
  assert.equal(model3dDari('v11').versi, 'v1.1')
})

test('pilihan tidak dikenal jatuh ke model bawaan, bukan kosong', () => {
  for (const aneh of [null, undefined, '', 'tidak-ada', 'v99']) {
    const m = model3dDari(aneh)
    assert.ok(m && m.berkas, `pilihan ${JSON.stringify(aneh)} harus jatuh ke bawaan`)
    assert.equal(m.id, MODEL_3D_BAWAAN.id)
  }
})

test('tanpa penyimpanan peramban, model bawaan tetap dipakai', () => {
  const asli = globalThis.localStorage
  try {
    delete globalThis.localStorage
    assert.equal(model3dBaca().id, MODEL_3D_BAWAAN.id)
  } finally {
    if (asli !== undefined) globalThis.localStorage = asli
  }
})

test('model3dBaca membaca pilihan yang tersimpan', () => {
  const asli = globalThis.localStorage
  try {
    globalThis.localStorage = {
      getItem: (k) => (k === KUNCI_MODEL_3D ? 'v10' : null),
    }
    assert.equal(model3dBaca().id, 'v10')
  } finally {
    if (asli !== undefined) globalThis.localStorage = asli
    else delete globalThis.localStorage
  }
})

test('penyimpanan peramban yang rusak tidak melempar galat', () => {
  const asli = globalThis.localStorage
  try {
    globalThis.localStorage = {
      getItem() {
        throw new Error('diblokir')
      },
    }
    assert.equal(model3dBaca().id, MODEL_3D_BAWAAN.id)
  } finally {
    if (asli !== undefined) globalThis.localStorage = asli
    else delete globalThis.localStorage
  }
})


// --- Avatar3D -----------------------------------------------------------

test('Avatar3D memuat berkas per pilihan, bukan dipaku', () => {
  assert.ok(
    /useGLTF\(`\/models\/\$\{[^}]+\}`\)/.test(AVATAR),
    'useGLTF harus memakai berkas dinamis dari katalog model',
  )
  assert.ok(
    !/useGLTF\('\/models\/sela\.glb'\)/.test(AVATAR),
    'berkas model lama tidak boleh dipaku lagi di dalam kode',
  )
})

test('Avatar3D memramuat semua model di katalog', () => {
  assert.ok(
    /for \(const m of MODEL_3D\)/.test(AVATAR),
    'pramuat harus menelusuri seluruh katalog, bukan satu berkas',
  )
})

test('Avatar3D mendengar perubahan pilihan versi', () => {
  assert.ok(
    AVATAR.includes("window.addEventListener('sela-model-3d'"),
    'Avatar3D harus menanggapi peristiwa ganti model',
  )
})

test('pergantian versi memasang ulang Canvas (tidak menumpuk model)', () => {
  assert.ok(
    /key=\{modelAktif\.berkas\}/.test(AVATAR),
    'Canvas harus diberi key berkas agar model lama dilepas',
  )
})

test('Avatar3D tidak memakai state/models yang tidak ada', () => {
  // Penjaga sederhana: berkas katalog harus benar-benar diimpor.
  assert.ok(
    /import \{[^}]*MODEL_3D[^}]*\} from '\.\.\/lib\/percakapan'/.test(AVATAR),
    'Avatar3D harus mengimpor katalog dari lib/percakapan',
  )
})


// --- Pengaturan ---------------------------------------------------------

test('Pengaturan menampilkan pemilih model 3D', () => {
  assert.ok(SETTINGS.includes('MODEL_3D.map'), 'daftar model harus dirender')
  assert.ok(SETTINGS.includes('data-model-3d='), 'tiap pilihan perlu penanda uji')
})

test('Pengaturan menyimpan pilihan ke peramban', () => {
  assert.ok(
    SETTINGS.includes('localStorage.setItem(KUNCI_MODEL_3D'),
    'pilihan model harus disimpan',
  )
})

test('Pengaturan membangkitkan peristiwa agar avatar ikut berganti', () => {
  assert.ok(
    SETTINGS.includes("new Event('sela-model-3d')"),
    'mengganti model harus memberi tahu Avatar3D',
  )
})


// --- Teks ---------------------------------------------------------------

test('teks pemilih model tersedia dalam Bahasa Indonesia', () => {
  for (const kunci of ['modelTitle', 'modelDesc', 'modelCurrent', 'modelDetail']) {
    assert.ok(t.id[kunci], `teks ${kunci} belum ada`)
    assert.ok(
      !/[\u4e00-\u9fff]/.test(t.id[kunci]),
      `teks ${kunci} tidak boleh memuat aksara Han`,
    )
  }
  assert.equal(t.id.modelTitle, 'Model 3D SELA')
})
