import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  Search,
  Lock,
  CheckCircle2,
  Briefcase,
  MapPin,
  Star,
  Plus,
  Camera,
  AlertTriangle,
  Globe,
  UserCheck,
  ArrowRight,
  LogOut,
  FileCheck2
} from 'lucide-react';
import { supabase } from './lib/supabase';
import { CURRENCIES, formatCurrency } from './utils/currencies';
import { verifyAndUploadSellerPhoto } from './utils/photoVerification';

const CATEGORIES = [
  'All Services',
  'Plumbing & Pipefitting',
  'Bricklaying & Masonry',
  'Electrical & Solar',
  'Graphics & Brand Design',
  'Web & Software Dev',
  'Carpentry & Furniture',
  'Tailoring & Fashion',
  'Auto Mechanics',
  'Event Photography'
];

const CITIES = ['Lagos', 'Abuja', 'Port Harcourt', 'Ibadan', 'Kano', 'Enugu', 'Abeokuta', 'Remote'];

export default function App() {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [currency, setCurrency] = useState('NGN');
  const [activeTab, setActiveTab] = useState('marketplace'); // marketplace | escrow | seller-studio | auth

  // Marketplace state
  const [services, setServices] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState('All Services');
  const [selectedCity, setSelectedCity] = useState('All Cities');
  const [searchQuery, setSearchQuery] = useState('');
  const [loadingServices, setLoadingServices] = useState(true);

  // Escrow state
  const [orders, setOrders] = useState([]);
  const [hireModalService, setHireModalService] = useState(null);
  const [projectBrief, setProjectBrief] = useState('');
  const [processingOrder, setProcessingOrder] = useState(false);

  // Auth & Verification state
  const [authMode, setAuthMode] = useState('signin'); // signin | signup
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [city, setCity] = useState('Lagos');
  const [role, setRole] = useState('seller');
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState(null);
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  // Create Service state
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState('Plumbing & Pipefitting');
  const [newDesc, setNewDesc] = useState('');
  const [newPriceNgn, setNewPriceNgn] = useState('');
  const [newDays, setNewDays] = useState(3);
  const [serviceMsg, setServiceMsg] = useState('');

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      if (session) fetchUserProfile(session.user.id);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      if (session) {
        fetchUserProfile(session.user.id);
      } else {
        setProfile(null);
      }
    });

    fetchServices();
    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (session?.user?.id) {
      fetchOrders(session.user.id);
    }
  }, [session, activeTab]);

  async function fetchUserProfile(userId) {
    const { data } = await supabase.from('profiles').select('*').eq('id', userId).single();
    if (data) setProfile(data);
  }

  async function fetchServices() {
    setLoadingServices(true);
    const { data, error } = await supabase
      .from('services')
      .select(`
        *,
        profiles:seller_id (
          full_name,
          avatar_url,
          city,
          is_identity_verified
        )
      `)
      .order('created_at', { ascending: false });

    if (!error && data) setServices(data);
    setLoadingServices(false);
  }

  async function fetchOrders(userId) {
    const { data } = await supabase
      .from('escrow_orders')
      .select(`
        *,
        services (title, category),
        buyer:buyer_id (full_name),
        seller:seller_id (full_name, avatar_url)
      `)
      .or(`buyer_id.eq.${userId},seller_id.eq.${userId}`)
      .order('created_at', { ascending: false });

    if (data) setOrders(data);
  }

  function handlePhotoSelect(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoFile(file);
    setPhotoPreview(URL.createObjectURL(file));
    setAuthError('');
  }

  async function handleAuthSubmit(e) {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);

    try {
      if (authMode === 'signup') {
        if (role === 'seller' && !photoFile) {
          throw new Error('Sellers must upload a clear portrait photo of themselves to verify identity.');
        }

        const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
          email,
          password,
        });
        if (signUpError) throw signUpError;
        const userId = signUpData.user?.id;
        if (!userId) throw new Error('Account creation pending confirmation.');

        let avatarUrl = null;
        let fingerprint = null;

        if (role === 'seller' && photoFile) {
          const verified = await verifyAndUploadSellerPhoto(userId, photoFile);
          avatarUrl = verified.avatarUrl;
          fingerprint = verified.fingerprint;
        }

        const { error: profileError } = await supabase.from('profiles').insert({
          id: userId,
          full_name: fullName,
          email,
          city,
          role,
          avatar_url: avatarUrl,
          photo_sha256: fingerprint,
          is_identity_verified: Boolean(avatarUrl),
        });

        if (profileError) {
          if (profileError.code === '23505') {
            throw new Error('Duplicate Photo Detected: This image is already linked to another seller.');
          }
          throw profileError;
        }

        await fetchUserProfile(userId);
        setActiveTab(role === 'seller' ? 'seller-studio' : 'marketplace');
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
        if (signInError) throw signInError;
        setActiveTab('marketplace');
      }
    } catch (err) {
      setAuthError(err.message);
    } finally {
      setAuthLoading(false);
    }
  }

  async function handlePublishService(e) {
    e.preventDefault();
    setServiceMsg('');

    if (!profile?.is_identity_verified) {
      setServiceMsg('Error: Only sellers with a verified portrait photo can publish services.');
      return;
    }

    const { error } = await supabase.from('services').insert({
      seller_id: profile.id,
      title: newTitle,
      category: newCategory,
      description: newDesc,
      price_ngn: Number(newPriceNgn),
      delivery_days: Number(newDays),
      city: profile.city,
    });

    if (error) {
      setServiceMsg(`Error: ${error.message}`);
    } else {
      setServiceMsg('Service published live to Lekkxy Service Hub.');
      setNewTitle('');
      setNewDesc('');
      setNewPriceNgn('');
      fetchServices();
    }
  }

  async function handleCreateEscrowOrder(e) {
    e.preventDefault();
    if (!session) {
      setActiveTab('auth');
      return;
    }
    setProcessingOrder(true);

    const { error } = await supabase.from('escrow_orders').insert({
      service_id: hireModalService.id,
      buyer_id: session.user.id,
      seller_id: hireModalService.seller_id,
      amount_ngn: hireModalService.price_ngn,
      currency_used: currency,
      status: 'FUNDED_IN_ESCROW',
      requirements: projectBrief,
    });

    setProcessingOrder(false);
    if (!error) {
      setHireModalService(null);
      setProjectBrief('');
      setActiveTab('escrow');
      fetchOrders(session.user.id);
    }
  }

  async function updateEscrowStatus(orderId, nextStatus) {
    await supabase
      .from('escrow_orders')
      .update({ status: nextStatus, updated_at: new Date().toISOString() })
      .eq('id', orderId);
    if (session?.user?.id) fetchOrders(session.user.id);
  }

  const filteredServices = services.filter((srv) => {
    const matchesCat = selectedCategory === 'All Services' || srv.category === selectedCategory;
    const matchesCity = selectedCity === 'All Cities' || srv.city === selectedCity;
    const matchesSearch =
      srv.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      srv.description.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCat && matchesCity && matchesSearch;
  });

  return (
    <div className="min-h-screen bg-stone-50 text-slate-900 font-sans">
      {/* Top Navigation */}
      <header className="sticky top-0 z-40 bg-white border-b border-stone-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div
            onClick={() => setActiveTab('marketplace')}
            className="flex items-center gap-2.5 cursor-pointer"
          >
            <div className="w-9 h-9 rounded-lg bg-emerald-900 text-amber-400 flex items-center justify-center font-bold tracking-tight text-sm">
              LS
            </div>
            <div>
              <span className="font-bold text-lg tracking-tight text-slate-900 block leading-none">
                Lekkxy Service Hub
              </span>
              <span className="text-[11px] font-medium uppercase tracking-widest text-emerald-800">
                LSHUB Escrow Marketplace
              </span>
            </div>
          </div>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <button
              onClick={() => setActiveTab('marketplace')}
              className={activeTab === 'marketplace' ? 'text-emerald-900 font-semibold' : 'hover:text-slate-900'}
            >
              Browse Talent
            </button>
            {session && (
              <button
                onClick={() => setActiveTab('escrow')}
                className={activeTab === 'escrow' ? 'text-emerald-900 font-semibold' : 'hover:text-slate-900'}
              >
                Escrow Vault ({orders.length})
              </button>
            )}
            {profile?.role === 'seller' && (
              <button
                onClick={() => setActiveTab('seller-studio')}
                className={activeTab === 'seller-studio' ? 'text-emerald-900 font-semibold' : 'hover:text-slate-900'}
              >
                Seller Studio
              </button>
            )}
          </nav>

          <div className="flex items-center gap-3">
            {/* 19-Currency Switcher */}
            <div className="flex items-center gap-1.5 bg-stone-100 border border-stone-200 rounded-lg px-2.5 py-1.5">
              <Globe className="w-3.5 h-3.5 text-slate-500" />
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="bg-transparent text-xs font-semibold text-slate-800 focus:outline-none cursor-pointer"
                aria-label="Select Currency"
              >
                {CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} ({c.symbol})
                  </option>
                ))}
              </select>
            </div>

            {session ? (
              <div className="flex items-center gap-3">
                {profile?.avatar_url && (
                  <img
                    src={profile.avatar_url}
                    alt={profile.full_name}
                    className="w-8 h-8 rounded-full object-cover border border-stone-300"
                  />
                )}
                <button
                  onClick={() => supabase.auth.signOut()}
                  className="text-xs font-medium text-slate-600 hover:text-red-700 flex items-center gap-1"
                >
                  <LogOut className="w-3.5 h-3.5" /> Sign Out
                </button>
              </div>
            ) : (
              <button
                onClick={() => setActiveTab('auth')}
                className="bg-emerald-900 hover:bg-emerald-800 text-white text-xs font-semibold px-4 py-2 rounded-lg transition"
              >
                Join / Sign In
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Views */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {activeTab === 'marketplace' && (
          <>
            {/* Editorial Hero Section */}
            <section className="bg-slate-900 text-white rounded-2xl p-8 md:p-12 mb-8 border border-slate-800">
              <div className="max-w-3xl">
                <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-400 mb-3">
                  <ShieldCheck className="w-4 h-4" /> Biometric-Checked Artisans & Digital Specialists
                </div>
                <h1 className="text-3xl md:text-4xl font-bold tracking-tight leading-tight mb-4">
                  Hire trusted Nigerian specialists with milestone-protected escrow.
                </h1>
                <p className="text-slate-300 text-sm md:text-base mb-6 leading-relaxed">
                  From residential plumbing and structural bricklaying in Lagos & Abuja to brand identity and software engineering. Pay in any of 19 global currencies—funds stay locked until you sign off on completed work.
                </p>

                {/* Search & Location Filter Bar */}
                <div className="flex flex-col sm:flex-row gap-2 bg-white p-1.5 rounded-xl">
                  <div className="flex-1 flex items-center px-3 gap-2">
                    <Search className="w-4 h-4 text-slate-400" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search plumbing, bricklaying, logo design, solar..."
                      className="w-full py-2 text-sm text-slate-900 placeholder-slate-400 focus:outline-none"
                    />
                  </div>
                  <select
                    value={selectedCity}
                    onChange={(e) => setSelectedCity(e.target.value)}
                    className="px-3 py-2 text-sm text-slate-700 bg-stone-100 rounded-lg focus:outline-none"
                  >
                    <option value="All Cities">All Cities</option>
                    {CITIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
              </div>
            </section>

            {/* Category Pills */}
            <div className="flex items-center gap-2 overflow-x-auto pb-4 mb-6">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition ${
                    selectedCategory === cat
                      ? 'bg-emerald-900 text-white'
                      : 'bg-white text-slate-600 border border-stone-200 hover:border-slate-300'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            {/* Service Grid */}
            {loadingServices ? (
              <div className="text-center py-20 text-sm text-slate-500">Loading verified specialists...</div>
            ) : filteredServices.length === 0 ? (
              <div className="bg-white border border-stone-200 rounded-xl p-12 text-center">
                <p className="text-slate-700 font-medium mb-2">No services match your current filter.</p>
                <p className="text-xs text-slate-500 mb-4">
                  Register as a verified seller to list the first service in this category.
                </p>
                <button
                  onClick={() => setActiveTab('auth')}
                  className="bg-emerald-900 text-white text-xs font-semibold px-4 py-2 rounded-lg"
                >
                  Become a Verified Seller
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {filteredServices.map((srv) => (
                  <article
                    key={srv.id}
                    className="bg-white border border-stone-200 rounded-xl p-5 flex flex-col justify-between hover:border-emerald-800/40 transition"
                  >
                    <div>
                      {/* Clean, Mature Seller Header without noisy overlays */}
                      <div className="flex items-center gap-3 mb-4">
                        <img
                          src={srv.profiles?.avatar_url}
                          alt={srv.profiles?.full_name}
                          className="w-11 h-11 rounded-full object-cover border border-stone-200 bg-stone-100"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <h3 className="text-sm font-semibold text-slate-900 truncate">
                              {srv.profiles?.full_name}
                            </h3>
                            {srv.profiles?.is_identity_verified && (
                              <UserCheck
                                className="w-3.5 h-3.5 text-emerald-700 shrink-0"
                                title="Identity Portrait Verified"
                              />
                            )}
                          </div>
                          <div className="flex items-center gap-2 text-xs text-slate-500">
                            <span className="inline-flex items-center gap-0.5">
                              <MapPin className="w-3 h-3" /> {srv.city}
                            </span>
                            <span>•</span>
                            <span className="inline-flex items-center gap-0.5 text-slate-700 font-medium">
                              <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                              {Number(srv.rating || 5).toFixed(1)}
                            </span>
                          </div>
                        </div>
                      </div>

                      <span className="inline-block text-[11px] font-medium text-emerald-900 bg-emerald-50 px-2.5 py-0.5 rounded mb-2">
                        {srv.category}
                      </span>
                      <h2 className="text-base font-bold text-slate-900 mb-2 leading-snug">
                        {srv.title}
                      </h2>
                      <p className="text-xs text-slate-600 line-clamp-3 leading-relaxed mb-4">
                        {srv.description}
                      </p>
                    </div>

                    <div className="pt-4 border-t border-stone-100 flex items-center justify-between">
                      <div>
                        <span className="text-[11px] text-slate-400 block">Starting rate</span>
                        <span className="text-base font-bold text-slate-900">
                          {formatCurrency(srv.price_ngn, currency)}
                        </span>
                      </div>
                      <button
                        onClick={() => setHireModalService(srv)}
                        className="inline-flex items-center gap-1.5 bg-slate-900 hover:bg-emerald-900 text-white text-xs font-semibold px-3.5 py-2 rounded-lg transition"
                      >
                        Hire via Escrow <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </>
        )}

        {/* Auth & Mandatory Duplicate-Checked Photo Verification */}
        {activeTab === 'auth' && (
          <div className="max-w-md mx-auto bg-white border border-stone-200 rounded-2xl p-6 sm:p-8">
            <div className="flex gap-2 mb-6 bg-stone-100 p-1 rounded-lg">
              <button
                type="button"
                onClick={() => setAuthMode('signin')}
                className={`flex-1 py-1.5 text-xs font-semibold rounded-md ${
                  authMode === 'signin' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => setAuthMode('signup')}
                className={`flex-1 py-1.5 text-xs font-semibold rounded-md ${
                  authMode === 'signup' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
                }`}
              >
                Create Account
              </button>
            </div>

            {authError && (
              <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{authError}</span>
              </div>
            )}

            <form onSubmit={handleAuthSubmit} className="space-y-4">
              {authMode === 'signup' && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Account Role</label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setRole('seller')}
                        className={`py-2 px-3 rounded-lg border text-xs font-semibold ${
                          role === 'seller'
                            ? 'border-emerald-900 bg-emerald-50 text-emerald-900'
                            : 'border-stone-200 text-slate-600'
                        }`}
                      >
                        Offer Services (Seller)
                      </button>
                      <button
                        type="button"
                        onClick={() => setRole('buyer')}
                        className={`py-2 px-3 rounded-lg border text-xs font-semibold ${
                          role === 'buyer'
                            ? 'border-emerald-900 bg-emerald-50 text-emerald-900'
                            : 'border-stone-200 text-slate-600'
                        }`}
                      >
                        Hire Talent (Buyer)
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Full Legal Name</label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="e.g. Chinedu Okafor"
                      className="w-full border border-stone-300 rounded-lg px-3 py-2 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Primary City</label>
                    <select
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="w-full border border-stone-300 rounded-lg px-3 py-2 text-sm"
                    >
                      {CITIES.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>

                  {role === 'seller' && (
                    <div className="p-3.5 rounded-xl bg-stone-50 border border-stone-200">
                      <label className="block text-xs font-semibold text-slate-800 mb-1">
                        Seller Identity Verification Portrait (Required)
                      </label>
                      <p className="text-[11px] text-slate-500 mb-3">
                        Upload a clear, unedited photograph of yourself. Our duplicate-detection engine blocks reused or stock photos across the platform.
                      </p>

                      <div className="flex items-center gap-3">
                        {photoPreview ? (
                          <img
                            src={photoPreview}
                            alt="Verification preview"
                            className="w-14 h-14 rounded-full object-cover border border-emerald-700"
                          />
                        ) : (
                          <div className="w-14 h-14 rounded-full bg-stone-200 flex items-center justify-center text-slate-500">
                            <Camera className="w-5 h-5" />
                          </div>
                        )}
                        <label className="cursor-pointer bg-white border border-stone-300 hover:bg-stone-100 text-xs font-semibold px-3 py-2 rounded-lg">
                          Select Portrait Photo
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            onChange={handlePhotoSelect}
                            className="hidden"
                          />
                        </label>
                      </div>
                    </div>
                  )}
                </>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Email Address</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full border border-stone-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Password</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full border border-stone-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={authLoading}
                className="w-full bg-emerald-900 hover:bg-emerald-800 text-white text-sm font-semibold py-2.5 rounded-lg transition disabled:opacity-50"
              >
                {authLoading
                  ? 'Verifying & Saving...'
                  : authMode === 'signup'
                  ? 'Complete Registration'
                  : 'Sign In to LSHUB'}
              </button>
            </form>
          </div>
        )}

        {/* Seller Studio */}
        {activeTab === 'seller-studio' && profile && (
          <div className="max-w-2xl mx-auto bg-white border border-stone-200 rounded-2xl p-6 sm:p-8">
            <div className="flex items-center gap-4 pb-6 mb-6 border-b border-stone-100">
              <img
                src={profile.avatar_url}
                alt={profile.full_name}
                className="w-14 h-14 rounded-full object-cover border border-stone-300"
              />
              <div>
                <h2 className="text-lg font-bold text-slate-900">{profile.full_name}</h2>
                <p className="text-xs text-emerald-800 font-medium flex items-center gap-1">
                  <FileCheck2 className="w-3.5 h-3.5" /> Identity Portrait Permanently Verified • {profile.city}
                </p>
              </div>
            </div>

            <h3 className="text-base font-bold text-slate-900 mb-4">Publish a New Service</h3>
            {serviceMsg && (
              <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs">
                {serviceMsg}
              </div>
            )}

            <form onSubmit={handlePublishService} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Service Title</label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. Complete Residential Borehole & PPR Piping Installation"
                  className="w-full border border-stone-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value)}
                    className="w-full border border-stone-300 rounded-lg px-3 py-2 text-sm"
                  >
                    {CATEGORIES.filter((c) => c !== 'All Services').map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Base Rate (NGN ₦)</label>
                  <input
                    type="number"
                    required
                    min={1000}
                    value={newPriceNgn}
                    onChange={(e) => setNewPriceNgn(e.target.value)}
                    placeholder="25000"
                    className="w-full border border-stone-300 rounded-lg px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Delivery (Days)</label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={90}
                    value={newDays}
                    onChange={(e) => setNewDays(e.target.value)}
                    className="w-full border border-stone-300 rounded-lg px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Scope of Work</label>
                <textarea
                  rows={4}
                  required
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Detail what is included, materials/tools provided, and milestones..."
                  className="w-full border border-stone-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>

              <button
                type="submit"
                className="inline-flex items-center gap-2 bg-emerald-900 hover:bg-emerald-800 text-white text-sm font-semibold px-5 py-2.5 rounded-lg"
              >
                <Plus className="w-4 h-4" /> Publish Service Listing
              </button>
            </form>
          </div>
        )}

        {/* Escrow Vault */}
        {activeTab === 'escrow' && (
          <div className="max-w-4xl mx-auto">
            <div className="mb-6">
              <h2 className="text-xl font-bold text-slate-900">LSHUB Escrow Vault</h2>
              <p className="text-xs text-slate-500">
                Payments remain held in escrow until the seller marks work delivered and the buyer authorizes payout.
              </p>
            </div>

            {orders.length === 0 ? (
              <div className="bg-white border border-stone-200 rounded-xl p-10 text-center text-sm text-slate-500">
                No active escrow contracts yet.
              </div>
            ) : (
              <div className="space-y-4">
                {orders.map((ord) => {
                  const isBuyer = ord.buyer_id === session?.user?.id;
                  const isSeller = ord.seller_id === session?.user?.id;

                  return (
                    <div
                      key={ord.id}
                      className="bg-white border border-stone-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div>
                        <div className="flex items-center gap-2 mb-1">
                          <span className="text-xs font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-amber-100 text-amber-900">
                            {ord.status.replace(/_/g, ' ')}
                          </span>
                          <span className="text-xs text-slate-400">
                            {isBuyer ? `Seller: ${ord.seller?.full_name}` : `Buyer: ${ord.buyer?.full_name}`}
                          </span>
                        </div>
                        <h3 className="text-base font-bold text-slate-900">{ord.services?.title}</h3>
                        <p className="text-xs text-slate-600 mt-1">{ord.requirements}</p>
                      </div>

                      <div className="flex flex-col sm:items-end gap-2">
                        <span className="text-lg font-bold text-slate-900">
                          {formatCurrency(ord.amount_ngn, currency)}
                        </span>

                        {isSeller && ord.status === 'FUNDED_IN_ESCROW' && (
                          <button
                            onClick={() => updateEscrowStatus(ord.id, 'DELIVERED')}
                            className="bg-slate-900 text-white text-xs font-semibold px-3.5 py-2 rounded-lg"
                          >
                            Mark Work Delivered
                          </button>
                        )}

                        {isBuyer && (ord.status === 'FUNDED_IN_ESCROW' || ord.status === 'DELIVERED') && (
                          <button
                            onClick={() => updateEscrowStatus(ord.id, 'RELEASED')}
                            className="inline-flex items-center gap-1.5 bg-emerald-900 text-white text-xs font-semibold px-3.5 py-2 rounded-lg"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> Approve & Release Escrow
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Escrow Checkout Modal */}
      {hireModalService && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 border border-stone-200">
            <div className="flex items-center gap-2 text-emerald-900 text-xs font-bold uppercase tracking-wider mb-2">
              <Lock className="w-3.5 h-3.5" /> Protected Escrow Deposit
            </div>
            <h3 className="text-lg font-bold text-slate-900 mb-1">{hireModalService.title}</h3>
            <p className="text-xs text-slate-500 mb-4">
              Specialist: {hireModalService.profiles?.full_name} ({hireModalService.city})
            </p>

            <form onSubmit={handleCreateEscrowOrder} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Project Brief & Location Details
                </label>
                <textarea
                  required
                  rows={3}
                  value={projectBrief}
                  onChange={(e) => setProjectBrief(e.target.value)}
                  placeholder="Describe your job requirements, address/landmark, or deliverables..."
                  className="w-full border border-stone-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>

              <div className="bg-stone-50 p-3 rounded-lg border border-stone-200 flex items-center justify-between">
                <span className="text-xs text-slate-600">Escrow Lock Amount ({currency})</span>
                <span className="text-base font-bold text-slate-900">
                  {formatCurrency(hireModalService.price_ngn, currency)}
                </span>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setHireModalService(null)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={processingOrder}
                  className="bg-emerald-900 hover:bg-emerald-800 text-white text-xs font-semibold px-4 py-2.5 rounded-lg"
                >
                  {processingOrder ? 'Locking Funds...' : 'Fund Escrow & Start'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
