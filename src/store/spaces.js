// Copyright (c) dendr000. MIT License.
// 분류·자료·틀 페이지: 열기·만들기·삭제
import { getApi } from '../lib/api.js'

export function createSpaces(set, get) {
  return {
    // Opens a category: loads its page for editing if one already exists,
    // otherwise just switches the viewer into category mode so the "만들기"
    // CTA can show.
    async openCategory(name) {
      const api = getApi()
      await get().flushActiveTabToDisk()
      const entry = get().categoryIndex[name]
      if (entry?.pagePath) {
        const content = await api.readFile(entry.pagePath)
        get().showInTab({
          openPath: entry.pagePath,
          openName: entry.pageName,
          rawText: content,
          isDirty: false,
          saveStatus: 'idle',
          viewingCategory: name,
          viewingData: null,
          viewingTemplate: null,
        })
      } else {
        get().showInTab({
          openPath: null,
          openName: null,
          rawText: '',
          isDirty: false,
          saveStatus: 'idle',
          viewingCategory: name,
          viewingData: null,
          viewingTemplate: null,
        })
      }
    },

    closeCategory() {
      set({ viewingCategory: null })
    },

    async createCategoryPage(categoryName) {
      const api = getApi()
      const { workspacePath } = get()
      if (!workspacePath) return
      await api.ensureCategoryPage(workspacePath, categoryName)
      await get().rebuildIndexes()
      await get().openCategory(categoryName)
    },

    // Deletes just the category's own page (description + its parent tags).
    // Documents still tagged with [[분류:이름]] keep showing up as members —
    // this only removes the empty/orphaned page itself, e.g. after renaming
    // every tag away from a category and leaving its page behind with 0 docs.
    async deleteCategoryPage(name) {
      const entry = get().categoryIndex[name]
      if (!entry?.pagePath) return false
      if (!(await get().removeFile(entry.pagePath, `분류:${name}`))) return false
      get().closeTabsByPath(entry.pagePath)
      if (get().viewingCategory === name) {
        set({ viewingCategory: null })
      }
      await get().rebuildIndexes()
      return true
    },

    // Opens a data entry (유형/이름): loads it for editing if a real file
    // exists yet, otherwise just switches the viewer into "자료" mode so the
    // "만들기" CTA can show. Mirrors openCategory.
    async openDataEntry(type, name) {
      const api = getApi()
      await get().flushActiveTabToDisk()
      const key = `${type}/${name}`
      const entry = get().dataIndex[key]
      if (entry?.path) {
        const content = await api.readFile(entry.path)
        get().showInTab({
          openPath: entry.path,
          openName: entry.name,
          rawText: content,
          isDirty: false,
          saveStatus: 'idle',
          viewingData: { type, name },
          viewingCategory: null,
          viewingTemplate: null,
        })
      } else {
        get().showInTab({
          openPath: null,
          openName: null,
          rawText: '',
          isDirty: false,
          saveStatus: 'idle',
          viewingData: { type, name },
          viewingCategory: null,
          viewingTemplate: null,
        })
      }
    },

    closeDataView() {
      set({ viewingData: null })
    },

    async createDataEntry(type, name) {
      const api = getApi()
      const { workspacePath } = get()
      if (!workspacePath) return
      await api.ensureDataEntry(workspacePath, type, name)
      await get().rebuildIndexes()
      await get().openDataEntry(type, name)
    },

    // Deletes just the data entry's own file. Documents that still reference
    // it via [[자료:유형/이름]] will show the "자료 없음" placeholder again.
    async deleteDataEntry(type, name) {
      const key = `${type}/${name}`
      const entry = get().dataIndex[key]
      if (!entry?.path) return false
      if (!(await get().removeFile(entry.path, key))) return false
      get().closeTabsByPath(entry.path)
      const viewingData = get().viewingData
      if (viewingData?.type === type && viewingData?.name === name) {
        set({ viewingData: null })
      }
      await get().rebuildIndexes()
      return true
    },

    // Opens a template (틀): loads it for editing if a real file exists yet,
    // otherwise just switches the viewer into "틀" mode so the "만들기" CTA
    // can show. Mirrors openCategory/openDataEntry.
    async openTemplate(name) {
      const api = getApi()
      await get().flushActiveTabToDisk()
      const entry = get().templateIndex[name]
      if (entry?.path) {
        const content = await api.readFile(entry.path)
        get().showInTab({
          openPath: entry.path,
          openName: entry.name,
          rawText: content,
          isDirty: false,
          saveStatus: 'idle',
          viewingTemplate: name,
          viewingCategory: null,
          viewingData: null,
        })
      } else {
        get().showInTab({
          openPath: null,
          openName: null,
          rawText: '',
          isDirty: false,
          saveStatus: 'idle',
          viewingTemplate: name,
          viewingCategory: null,
          viewingData: null,
        })
      }
    },

    closeTemplateView() {
      set({ viewingTemplate: null })
    },

    async createTemplate(name) {
      const api = getApi()
      const { workspacePath } = get()
      if (!workspacePath) return
      await api.ensureTemplate(workspacePath, name)
      await get().rebuildIndexes()
      await get().openTemplate(name)
    },

    // Deletes just the template's own file. Documents that still call
    // {{틀:이름}}/[include(이름)] will show the "틀 없음" placeholder again.
    async deleteTemplate(name) {
      const entry = get().templateIndex[name]
      if (!entry?.path) return false
      if (!(await get().removeFile(entry.path, `틀:${name}`))) return false
      get().closeTabsByPath(entry.path)
      if (get().viewingTemplate === name) {
        set({ viewingTemplate: null })
      }
      await get().rebuildIndexes()
      return true
    },
  }
}
