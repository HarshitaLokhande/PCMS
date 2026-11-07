// Vite bakes VITE_API_URL in at build time, so set it on the host before building.
export const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5000').replace(/\/+$/, '');
