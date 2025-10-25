import { useState, useEffect } from 'react'
import './App.css'
import t3kLogo from './assets/t3k.svg'

// API Domain from environment variable
const API_DOMAIN = import.meta.env.VITE_TONE3000_API_DOMAIN || 'https://www.tone3000.com'
const redirectUrl = encodeURIComponent('http://localhost:3001')

// Enums
enum Gear {
  Amp = 'amp',
  FullRig = 'full-rig',
  Pedal = 'pedal',
  Outboard = 'outboard',
  Ir = 'ir'
}

enum Platform {
  Nam = 'nam',
  Ir = 'ir',
  AidaX = 'aida-x',
  AaSnapshot = 'aa-snapshot',
  Proteus = 'proteus'
}

enum License {
  T3k = 't3k',
  CcBy = 'cc-by',
  CcBySa = 'cc-by-sa',
  CcByNc = 'cc-by-nc',
  CcByNcSa = 'cc-by-nc-sa',
  CcByNd = 'cc-by-nd',
  CcByNcNd = 'cc-by-nc-nd',
  Cco = 'cco'
}

enum Size {
  Standard = 'standard',
  Lite = 'lite',
  Feather = 'feather',
  Nano = 'nano',
  Custom = 'custom'
}

// Base interfaces
interface EmbeddedUser {
  id: string;
  username: string;
  avatar_url: string | null;
  url: string;
}

interface User extends EmbeddedUser {
  bio: string | null;
  links: string[] | null;
  created_at: string;
  updated_at: string;
}

interface Make {
  id: number;
  name: string;
}

interface Tag {
  id: number;
  name: string;
}

interface Tone {
  id: number;
  user_id: string;
  user: EmbeddedUser;
  created_at: string;
  updated_at: string;
  title: string;
  description: string | null;
  gear: Gear;
  images: string[] | null;
  is_public: boolean | null;
  links: string[] | null;
  platform: Platform;
  license: License;
  sizes: Size[];
  makes: Make[];
  tags: Tag[];
  models_count: number;
  downloads_count: number;
  favorites_count: number;
  url: string;
}

interface Model {
  id: number;
  created_at: string;
  updated_at: string;
  user_id: string;
  model_url: string;
  name: string;
  size: Size;
  tone_id: number;
}

interface PaginatedResponse<T> {
  data: T[];
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
}

type TonesResponse = PaginatedResponse<Tone>;
type ModelsResponse = PaginatedResponse<Model>;

interface Session {
  access_token: string;
  refresh_token: string;
  expires_in: number;  // seconds until token expires
  token_type: 'bearer';
}

/**
 * Simple fetch wrapper that handles token refresh automatically
 */
export async function t3kFetch(url: string): Promise<Response> {
  let accessToken = localStorage.getItem('tone3000_access_token')
  const expiresAt = parseInt(localStorage.getItem('tone3000_expires_at') || '0')
  
  if (!accessToken) {
    throw new Error('No access token available')
  }

  // Check if token is expired or about to expire (within 30 seconds)
  if (Date.now() > expiresAt - 30000) {
    try {
      // Refresh the token
      const refreshToken = localStorage.getItem('tone3000_refresh_token')
      if (!refreshToken) {
        throw new Error('No refresh token available')
      }

      const refreshResponse = await fetch(`${API_DOMAIN}/api/v1/auth/session/refresh`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          refresh_token: refreshToken,
          access_token: accessToken
        })
      })

      if (!refreshResponse.ok) {
        // Clear tokens
        localStorage.removeItem('tone3000_access_token')
        localStorage.removeItem('tone3000_refresh_token')
        localStorage.removeItem('tone3000_expires_at')
        // Redirect to login
        window.location.href = `${API_DOMAIN}/api/v1/auth?redirect_url=${redirectUrl}`
        throw new Error('Token refresh failed')
      }

      const tokens = await refreshResponse.json() as Session
      
      // Store new tokens and expiration
      localStorage.setItem('tone3000_access_token', tokens.access_token)
      localStorage.setItem('tone3000_refresh_token', tokens.refresh_token)
      localStorage.setItem('tone3000_expires_at', String(Date.now() + (tokens.expires_in * 1000)))

      // Update access token for this request
      accessToken = tokens.access_token
    } catch (refreshError) {
      throw new Error('Authentication failed and token refresh unsuccessful')
    }
  }

  // Make the request with current or refreshed token
  let response = await fetch(url, {
    method: 'GET',
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    }
  })

  // If unauthorized, try to refresh and retry once
  if (response.status === 401) {
    try {
      // Refresh the token
      const refreshToken = localStorage.getItem('tone3000_refresh_token')
      if (!refreshToken) {
        throw new Error('No refresh token available')
      }

      const refreshResponse = await fetch(`${API_DOMAIN}/api/v1/auth/session/refresh`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          refresh_token: refreshToken,
          access_token: accessToken
        })
      })

      if (!refreshResponse.ok) {
        // Clear tokens
        localStorage.removeItem('tone3000_access_token')
        localStorage.removeItem('tone3000_refresh_token')
        localStorage.removeItem('tone3000_expires_at')
        // Redirect to login
        window.location.href = `${API_DOMAIN}/api/v1/auth?redirect_url=${redirectUrl}`
        throw new Error('Token refresh failed')
      }

      const tokens = await refreshResponse.json() as Session
      
      // Store new tokens and expiration
      localStorage.setItem('tone3000_access_token', tokens.access_token)
      localStorage.setItem('tone3000_refresh_token', tokens.refresh_token)
      localStorage.setItem('tone3000_expires_at', String(Date.now() + (tokens.expires_in * 1000)))

      // Retry original request with new token
      response = await fetch(url, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${tokens.access_token}`,
          'Content-Type': 'application/json'
        }
      })

    } catch (refreshError) {
      throw new Error('Authentication failed and token refresh unsuccessful')
    }
  }

  return response
}

type ViewMode = 'created' | 'favorited' | 'profile' | 'models'

function App() {
  const [isLoggedIn, setIsLoggedIn] = useState(false)
  const [viewMode, setViewMode] = useState<ViewMode>('created')
  const [tones, setTones] = useState<Tone[]>([])
  const [models, setModels] = useState<Model[]>([])
  const [user, setUser] = useState<User | null>(null)
  const [currentTone, setCurrentTone] = useState<Tone | null>(null)
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [requireOtp, setRequireOtp] = useState(false)

  useEffect(() => {
    // Check for token in URL on component mount
    const params = new URLSearchParams(window.location.search)
    const apiKey = params.get('api_key')

    const handleAuth = async () => {
      // handshake with tone3000 to get session access token and refresh token
      const response = await fetch(`${API_DOMAIN}/api/v1/auth/session`, {
        method: 'POST',
        body: JSON.stringify({ api_key: apiKey })
      })

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`)
      }

      const data = await response.json() as Session
      
      localStorage.setItem('tone3000_access_token', data.access_token)
      localStorage.setItem('tone3000_refresh_token', data.refresh_token)
      localStorage.setItem('tone3000_expires_at', String(Date.now() + (data.expires_in * 1000)))
      setIsLoggedIn(true)
      // Clean up the URL
      window.history.replaceState({}, document.title, window.location.pathname)
    }

    if (apiKey) {
      localStorage.setItem('tone3000_api_key', apiKey)
      handleAuth()
    } else {
      // Check if we're already logged in
      const storedToken = localStorage.getItem('tone3000_access_token')
      if (storedToken) {
        setIsLoggedIn(true)
      }
    }
  }, [])

  const handleLogin = () => {
    const otpParam = requireOtp ? '&otp_only=true' : ''
    window.location.href = `${API_DOMAIN}/api/v1/auth?redirect_url=${redirectUrl}${otpParam}`
  }

  const fetchTones = async (endpoint: 'created' | 'favorited', pageNum: number = 1) => {
    setLoading(true)
    try {
      const response = await t3kFetch(`${API_DOMAIN}/api/v1/tones/${endpoint}?page=${pageNum}&page_size=12`)

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`)
      }

      const data = await response.json() as TonesResponse
      setTones(data.data)
      setPage(data.page)
      setTotalPages(data.total_pages)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch tones')
      setTones([])
    } finally {
      setLoading(false)
    }
  }

  const fetchUser = async () => {
    setLoading(true)
    try {
      const response = await t3kFetch(`${API_DOMAIN}/api/v1/user`)

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`)
      }

      const data = await response.json() as User
      setUser(data)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch user')
      setUser(null)
    } finally {
      setLoading(false)
    }
  }

  const fetchModels = async (tone: Tone) => {
    setLoading(true)
    setCurrentTone(tone)
    try {
      const response = await t3kFetch(`${API_DOMAIN}/api/v1/models?tone_id=${tone.id}&page=1&page_size=50`)

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`)
      }

      const data = await response.json() as ModelsResponse
      setModels(data.data)
      setViewMode('models')
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch models')
      setModels([])
    } finally {
      setLoading(false)
    }
  }

  // Load data when view mode changes
  useEffect(() => {
    if (!isLoggedIn) return

    if (viewMode === 'created') {
      fetchTones('created', page)
    } else if (viewMode === 'favorited') {
      fetchTones('favorited', page)
    } else if (viewMode === 'profile') {
      fetchUser()
    }
  }, [viewMode, page, isLoggedIn])

  const downloadModel = async (url: string) => {
    try {
      const response = await t3kFetch(url)

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`)
      }

      // download the model
      const blob = await response.blob()
      const _url = window.URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = _url
      a.download = url.split('/').pop()!;
      a.click()
      window.URL.revokeObjectURL(_url)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to download model')
    }
  }

  return (
    <div className="app-container">
      <header className="app-header">
        <h1 className="app-title">TONE3000 Browser</h1>
        <a className="t3k-api-logo-container" href="https://www.tone3000.com/api" target="_blank" rel="noopener noreferrer">
          <span>Powered by</span>
          <img src={t3kLogo} alt="T3k API Logo" className="t3k-api-logo" />
        </a>
      </header>

      <div className="app-content">
        {isLoggedIn ? (
          <>
            {/* Navigation Tabs */}
            <nav className="nav-tabs">
              <button
                onClick={() => { setViewMode('created'); setPage(1); }}
                className={`tab ${viewMode === 'created' ? 'active' : ''}`}
              >
                My Tones
              </button>
              <button
                onClick={() => { setViewMode('favorited'); setPage(1); }}
                className={`tab ${viewMode === 'favorited' ? 'active' : ''}`}
              >
                Favorites
              </button>
              <button
                onClick={() => setViewMode('profile')}
                className={`tab ${viewMode === 'profile' ? 'active' : ''}`}
              >
                Profile
              </button>
              {viewMode === 'models' && currentTone && (
                <button
                  onClick={() => setViewMode('created')}
                  className="tab active"
                >
                  ← Back to {currentTone.title}
                </button>
              )}
            </nav>

            {/* Error Message */}
            {error && (
              <div className="error-message">
                {error}
              </div>
            )}

            {/* Loading State */}
            {loading && (
              <div className="loading">Loading...</div>
            )}

            {/* Content Area */}
            {!loading && (
              <>
                {/* Tones Grid View */}
                {(viewMode === 'created' || viewMode === 'favorited') && (
                  <>
                    <div className="tones-grid">
                      {tones.length === 0 ? (
                        <div className="empty-state">
                          No tones found. {viewMode === 'created' ? 'Create your first tone on TONE3000!' : 'Start favoriting tones!'}
                        </div>
                      ) : (
                        tones.map((tone) => (
                          <div key={tone.id} className="tone-card">
                            <div className="tone-image-container">
                              {tone.images && tone.images[0] ? (
                                <img src={tone.images[0]} alt={tone.title} className="tone-image" />
                              ) : (
                                <div className="tone-placeholder">
                                  <span>{tone.gear.toUpperCase()}</span>
                                </div>
                              )}
                            </div>
                            <div className="tone-content">
                              <h3 className="tone-title">{tone.title}</h3>
                              {tone.description && (
                                <p className="tone-description">{tone.description}</p>
                              )}
                              <div className="tone-meta">
                                <span className="tone-badge">{tone.platform}</span>
                                <span className="tone-badge">{tone.gear}</span>
                              </div>
                              <div className="tone-stats">
                                <span title="Models">📦 {tone.models_count}</span>
                                <span title="Downloads">⬇️ {tone.downloads_count}</span>
                                <span title="Favorites">❤️ {tone.favorites_count}</span>
                              </div>
                              <div className="tone-actions">
                                <button
                                  onClick={() => fetchModels(tone)}
                                  className="button button-small"
                                >
                                  View Models
                                </button>
                                <a
                                  href={tone.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="button button-small button-secondary"
                                >
                                  Open on T3K
                                </a>
                              </div>
                            </div>
                          </div>
                        ))
                      )}
                    </div>

                    {/* Pagination */}
                    {totalPages > 1 && (
                      <div className="pagination">
                        <button
                          onClick={() => setPage(Math.max(1, page - 1))}
                          disabled={page === 1}
                          className="button button-small"
                        >
                          Previous
                        </button>
                        <span className="page-info">
                          Page {page} of {totalPages}
                        </span>
                        <button
                          onClick={() => setPage(Math.min(totalPages, page + 1))}
                          disabled={page === totalPages}
                          className="button button-small"
                        >
                          Next
                        </button>
                      </div>
                    )}
                  </>
                )}

                {/* Profile View */}
                {viewMode === 'profile' && user && (
                  <div className="profile-container">
                    <div className="profile-card">
                      {user.avatar_url && (
                        <img src={user.avatar_url} alt={user.username} className="profile-avatar" />
                      )}
                      <h2 className="profile-username">{user.username}</h2>
                      {user.bio && <p className="profile-bio">{user.bio}</p>}
                      <div className="profile-meta">
                        <p><strong>User ID:</strong> {user.id}</p>
                        <p><strong>Joined:</strong> {new Date(user.created_at).toLocaleDateString()}</p>
                      </div>
                      {user.links && user.links.length > 0 && (
                        <div className="profile-links">
                          <strong>Links:</strong>
                          {user.links.map((link, index) => (
                            <a key={index} href={link} target="_blank" rel="noopener noreferrer" className="profile-link">
                              {link}
                            </a>
                          ))}
                        </div>
                      )}
                      <a
                        href={user.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="button"
                      >
                        View on TONE3000
                      </a>
                    </div>
                  </div>
                )}

                {/* Models View */}
                {viewMode === 'models' && currentTone && (
                  <div className="models-container">
                    <div className="models-header">
                      <h2>{currentTone.title} - Models</h2>
                      <p className="models-count">{models.length} model(s) available</p>
                    </div>
                    <div className="models-list">
                      {models.length === 0 ? (
                        <div className="empty-state">No models found for this tone.</div>
                      ) : (
                        models.map((model) => (
                          <div key={model.id} className="model-card">
                            <div className="model-info">
                              <h3 className="model-name">{model.name}</h3>
                              <span className="model-badge">{model.size}</span>
                            </div>
                            <button
                              onClick={() => downloadModel(model.model_url)}
                              className="button button-small"
                            >
                              Download
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </>
            )}
          </>
        ) : (
          <div className="login-container">
            <div className="login-card">
              <h2>Welcome to TONE3000 Browser</h2>
              <p>Browse and download your guitar amp tones and models</p>
              <button onClick={handleLogin} className="button button-large">
                Log in with TONE3000
              </button>
              <div className="checkbox-group">
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={requireOtp}
                    onChange={(e) => setRequireOtp(e.target.checked)}
                    className="checkbox"
                  />
                  Require OTP login (for IoT devices)
                </label>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export default App
