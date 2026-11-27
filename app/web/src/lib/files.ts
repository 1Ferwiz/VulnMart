// Typed client for the Module E Files API. See docs/module-e-api.md.
import { apiRequest, jsonBody, queryString, type Paginated } from './http'

export interface StoredFile {
  id: string
  originalName: string
  mimeType: string
  sizeBytes: string
  isPublic: boolean
  createdAt: string
  url: string
}

export const filesApi = {
  list: (page = 1, limit = 20) =>
    apiRequest<Paginated<StoredFile>>(`/files${queryString({ page, limit })}`),

  upload: (file: File, isPublic: boolean) => {
    const form = new FormData()
    form.append('file', file)
    form.append('isPublic', String(isPublic))
    return apiRequest<StoredFile>('/files', { method: 'POST', body: form })
  },

  fetchRemote: (url: string, isPublic: boolean) =>
    apiRequest<StoredFile>('/files/fetch', jsonBody({ url, isPublic })),

  remove: (id: string) =>
    apiRequest<void>(`/files/${id}`, { method: 'DELETE' }),

  importProducts: (file: File) => {
    const form = new FormData()
    form.append('file', file)
    return apiRequest<{ imported: number }>('/files/import', {
      method: 'POST',
      body: form,
    })
  },

  downloadUrl: (id: string) => `/api/v1/files/${id}`,
  exportUrl: () => `/api/v1/files/export`,
}
