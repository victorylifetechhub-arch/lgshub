import React, { useState, useEffect, useRef } from 'react';
import {
  ShieldCheck,
  Search,
  Lock,
  CheckCircle2,
  MapPin,
  Star,
  Plus,
  Camera,
  AlertTriangle,
  Globe,
  UserCheck,
  ArrowRight,
  LogOut,
  FileCheck2,
  MessageSquareLock,
  Send,
  Image as ImageIcon,
  Handshake,
  ShieldAlert
} from 'lucide-react';
import { supabase } from './lib/supabase';
import { CURRENCIES, formatCurrency } from './utils/currencies';
import { verifyAndUploadSellerPhoto } from './utils/photoVerification';
import {
  ensureUserKeyPair,
  encryptChatMessage,
  decryptChatMessage
} from './utils/e2eeCrypto';
import { uploadGigImage16x9 } from './utils/gigImageUpload';

const MODERATOR_EMAIL = 'omoopeola1@gmail.com';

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
  const [myPrivateJwk, setMyPrivateJwk] = useState(null);
  const [currency, setCurrency] = useState('NGN');
  const [activeTab, setActiveTab] = useState('marketplace'); // marketplace | chat | escrow | seller-studio | moderator | auth

  const isModerator = session?.user?.email?.toLowerCase() === MODERATOR_EMAIL;

  // Marketplace state
  const [services, setServices] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState('All Services');
  const [selectedCity, setSelectedCity] = useState('All Cities');
  const [searchQuery, setSearchQuery] = useState('');
  const [loadingServices, setLoadingServices] = useState(true);

  // Escrow state (User-scoped vs Moderator-scoped)
  const [myOrders, setMyOrders] = useState([]);
  const [moderatorOrders, setModeratorOrders] = useState([]);
  const [hireModalService, setHireModalService] = useState(null);
  const [hireCustomPriceNgn, setHireCustomPriceNgn] = useState(null);
  const [projectBrief, setProjectBrief] = useState('');
  const [processingOrder, setProcessingOrder] = useState(false);

  // E2EE Chat state
  const [threads, setThreads] = useState([]);
  const [activeThread, setActiveThread] = useState(null);
  const [decryptedMessages, setDecryptedMessages] = useState([]);
  const [chatInput, setChatInput] = useState('');
  const [offerInputNgn, setOfferInputNgn] = useState('');
  const [showOfferBox, setShowOfferBox] = useState(false);
  const [sendingMsg, setSendingMsg] = useState(false);
  const chatBottomRef = useRef(null);

  // Auth & Verification state
  const [authMode, setAuthMode] = useState('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [city, setCity] = useState('Lagos');
  const [role, setRole] = useState('seller');
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState(null);
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  // Create Service state (including 16:9 image)
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState('Plumbing & Pipefitting');
  const [newDesc, setNewDesc] = useState('');
  const [newPriceNgn, setNewPriceNgn] = useState('');
  const [newDays, setNewDays] = useState(3);
  const [gigImageFile, setGigImageFile] = useState(null);
  const [gigImagePreview, setGigImagePreview] = useState(null);
  const [publishingGig, setPublishingGig] = useState(false);
  const [serviceMsg, setServiceMsg] = useState('');

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      if (session) initializeUserSession(session.user.id);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      if (session) {
        initializeUserSession(session.user.id);
      } else {
        setProfile(null);
        setMyPrivateJwk(null);
        setMyOrders([]);
        setModeratorOrders([]);
        setThreads([]);
      }
    });

    fetchServices();
    return () => listener.subscription.unsubscribe();
  }, []);

  async function initializeUserSession(userId) {
    await fetchUserProfile(userId);
    const privJwk = await ensureUserKeyPair(userId);
    setMyPrivateJwk(privJwk);
    fetchMyEscrowOrders(userId);
    fetchChatThreads(userId);
  }

  useEffect(() => {
    if (!session?.user?.id) return;
    fetchMyEscrowOrders(session.user.id);
    fetchChatThreads(session.user.id);
    if (isModerator && activeTab === 'moderator') {
      fetchAllEscrowForModerator();
    }
  }, [session, activeTab, isModerator]);

  // Realtime subscription for encrypted messages in active thread
  useEffect(() => {
    if (!activeThread || !myPrivateJwk || !session?.user?.id) return;

    loadAndDecryptMessages(activeThread);

    const channel = supabase
      .channel(`thread-${activeThread.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'encrypted_messages',
          filter: `thread_id=eq.${activeThread.id}`,
        },
        () => {
          loadAndDecryptMessages(activeThread);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [activeThread, myPrivateJwk]);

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
          is_identity_verified,
          public_key
        )
      `)
      .order('created_at', { ascending: false });

    if (!error && data) setServices(data);
    setLoadingServices(false);
  }

  // Strictly fetches ONLY escrow contracts attached to the current user (buyer OR seller)
  async function fetchMyEscrowOrders(userId) {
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

    if (data) setMyOrders(data);
  }

  // Moderator-only view across platform escrow contracts
  async function fetchAllEscrowForModerator() {
    if (!isModerator) return;
    const { data } = await supabase
      .from('escrow_orders')
      .select(`
        *,
        services (title, category),
        buyer:buyer_id (full_name, email),
        seller:seller_id (full_name, email)
      `)
      .order('created_at', { ascending: false });

    if (data) setModeratorOrders(data);
  }

  async function fetchChatThreads(userId) {
    const { data } = await supabase
      .from('chat_threads')
      .select(`
        *,
        services (id, title, price_ngn, cover_image_url),
        buyer:buyer_id (id, full_name, avatar_url, public_key),
        seller:seller_id (id, full_name, avatar_url, public_key)
      `)
      .or(`buyer_id.eq.${userId},seller_id.eq.${userId}`)
      .order('created_at', { ascending: false });

    if (data) {
      setThreads(data);
      if (activeThread) {
        const refreshed = data.find((t) => t.id === activeThread.id);
        if (refreshed) setActiveThread(refreshed);
      }
    }
  }

  async function openNegotiationChat(service) {
    if (!session) {
      setActiveTab('auth');
      return;
    }
    if (service.seller_id === session.user.id) {
      alert('You cannot start a buyer negotiation chat on your own service.');
      return;
    }

    // Find existing thread or create one
    const { data: existing } = await supabase
      .from('chat_threads')
      .select(`
        *,
        services (id, title, price_ngn, cover_image_url),
        buyer:buyer_id (id, full_name, avatar_url, public_key),
        seller:seller_id (id, full_name, avatar_url, public_key)
      `)
      .eq('service_id', service.id)
      .eq('buyer_id', session.user.id)
      .eq('seller_id', service.seller_id)
      .maybeSingle();

    if (existing) {
      setActiveThread(existing);
      setActiveTab('chat');
      return;
    }

    const { data: created, error } = await supabase
      .from('chat_threads')
      .insert({
        service_id: service.id,
        buyer_id: session.user.id,
        seller_id: service.seller_id,
        agreed_price_ngn: service.price_ngn,
      })
      .select(`
        *,
        services (id, title, price_ngn, cover_image_url),
        buyer:buyer_id (id, full_name, avatar_url, public_key),
        seller:seller_id (id, full_name, avatar_url, public_key)
      `)
      .single();

    if (!error && created) {
      await fetchChatThreads(session.user.id);
      setActiveThread(created);
      setActiveTab('chat');
    }
  }

  async function loadAndDecryptMessages(thread) {
    const peer = thread.buyer_id === session.user.id ? thread.seller : thread.buyer;
    if (!peer?.public_key || !myPrivateJwk) return;

    const { data: rawMsgs } = await supabase
      .from('encrypted_messages')
      .select('*')
      .eq('thread_id', thread.id)
      .order('created_at', { ascending: true });

    if (!rawMsgs) return;

    const decoded = await Promise.all(
      rawMsgs.map(async (m) => ({
        ...m,
        plaintext: await decryptChatMessage(m.ciphertext, m.iv, myPrivateJwk, peer.public_key),
      }))
    );

    setDecryptedMessages(decoded);
    setTimeout(() => chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 80);
  }

  async function handleSendEncryptedMessage(e) {
    e.preventDefault();
    if (!activeThread || !myPrivateJwk) return;
    if (!chatInput.trim() && !offerInputNgn) return;

    const peer = activeThread.buyer_id === session.user.id ? activeThread.seller : activeThread.buyer;
    if (!peer?.public_key) {
      alert('Recipient has not initialized their encryption key yet. Ask them to sign in once.');
      return;
    }

    setSendingMsg(true);
    const bodyText =
      chatInput.trim() ||
      `Proposed a custom service price of ${formatCurrency(Number(offerInputNgn), currency)}`;

    const { ciphertext, iv } = await encryptChatMessage(bodyText, myPrivateJwk, peer.public_key);

    await supabase.from('encrypted_messages').insert({
      thread_id: activeThread.id,
      sender_id: session.user.id,
      ciphertext,
      iv,
      proposed_price_ngn: offerInputNgn ? Number(offerInputNgn) : null,
    });

    setChatInput('');
    setOfferInputNgn('');
    setShowOfferBox(false);
    setSendingMsg(false);
    loadAndDecryptMessages(activeThread);
  }

  async function handleAcceptPriceOffer(msg) {
    if (!activeThread || !msg.proposed_price_ngn) return;

    await supabase
      .from('encrypted_messages')
      .update({ is_offer_accepted: true })
      .eq('id', msg.id);

    await supabase
      .from('chat_threads')
      .update({ agreed_price_ngn: msg.proposed_price_ngn })
      .eq('id', activeThread.id);

    await fetchChatThreads(session.user.id);
    loadAndDecryptMessages(activeThread);
  }

  function handlePhotoSelect(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoFile(file);
    setPhotoPreview(URL.createObjectURL(file));
    setAuthError('');
  }

  function handleGigImageSelect(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setGigImageFile(file);
    setGigImagePreview(URL.createObjectURL(file));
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

        await initializeUserSession(userId);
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
    if (!gigImageFile) {
      setServiceMsg('Error: Please select a 16:9 widescreen cover image for your service.');
      return;
    }

    setPublishingGig(true);
    try {
      const coverImageUrl = await uploadGigImage16x9(profile.id, gigImageFile);

      const { error } = await supabase.from('services').insert({
        seller_id: profile.id,
        title: newTitle,
        category: newCategory,
        description: newDesc,
        price_ngn: Number(newPriceNgn),
        delivery_days: Number(newDays),
        city: profile.city,
        cover_image_url: coverImageUrl,
      });

      if (error) throw error;

      setServiceMsg('Service published live with 16:9 widescreen cover image.');
      setNewTitle('');
      setNewDesc('');
      setNewPriceNgn('');
      setGigImageFile(null);
      setGigImagePreview(null);
      fetchServices();
    } catch (err) {
      setServiceMsg(`Error: ${err.message}`);
    } finally {
      setPublishingGig(false);
    }
  }

  async function handleCreateEscrowOrder(e) {
    e.preventDefault();
    if (!session) {
      setActiveTab('auth');
      return;
    }
    setProcessingOrder(true);

    const finalAmountNgn = hireCustomPriceNgn ?? hireModalService.price_ngn;

    const { error } = await supabase.from('escrow_orders').insert({
      service_id: hireModalService.id,
      buyer_id: session.user.id,
      seller_id: hireModalService.seller_id,
      amount_ngn: finalAmountNgn,
      currency_used: currency,
      status: 'FUNDED_IN_ESCROW',
      requirements: projectBrief,
    });

    setProcessingOrder(false);
    if (!error) {
      setHireModalService(null);
      setHireCustomPriceNgn(null);
      setProjectBrief('');
      setActiveTab('escrow');
      fetchMyEscrowOrders(session.user.id);
    }
  }

  async function updateEscrowStatus(orderId, nextStatus, fromModerator = false) {
    await supabase
      .from('escrow_orders')
      .update({ status: nextStatus, updated_at: new Date().toISOString() })
      .eq('id', orderId);

    if (fromModerator) {
      fetchAllEscrowForModerator();
    } else if (session?.user?.id) {
      fetchMyEscrowOrders(session.user.id);
    }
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

          <nav className="hidden md:flex items-center gap-5 text-sm font-medium text-slate-600">
            <button
              onClick={() => setActiveTab('marketplace')}
              className={activeTab === 'marketplace' ? 'text-emerald-900 font-semibold' : 'hover:text-slate-900'}
            >
              Browse Talent
            </button>
            {session && (
              <>
                <button
                  onClick={() => setActiveTab('chat')}
                  className={`inline-flex items-center gap-1.5 ${
                    activeTab === 'chat' ? 'text-emerald-900 font-semibold' : 'hover:text-slate-900'
                  }`}
                >
                  <MessageSquareLock className="w-3.5 h-3.5" /> Encrypted Chat ({threads.length})
                </button>
                <button
                  onClick={() => setActiveTab('escrow')}
                  className={activeTab === 'escrow' ? 'text-emerald-900 font-semibold' : 'hover:text-slate-900'}
                >
                  My Escrow ({myOrders.length})
                </button>
              </>
            )}
            {profile?.role === 'seller' && (
              <button
                onClick={() => setActiveTab('seller-studio')}
                className={activeTab === 'seller-studio' ? 'text-emerald-900 font-semibold' : 'hover:text-slate-900'}
              >
                Seller Studio
              </button>
            )}
            {/* Visible ONLY to omoopeola1@gmail.com */}
            {isModerator && (
              <button
                onClick={() => setActiveTab('moderator')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold ${
                  activeTab === 'moderator'
                    ? 'bg-amber-900 text-white'
                    : 'bg-amber-100 text-amber-950 hover:bg-amber-200'
                }`}
              >
                <ShieldAlert className="w-3.5 h-3.5" /> Escrow Moderator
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

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* MARKETPLACE VIEW */}
        {activeTab === 'marketplace' && (
          <>
            <section className="bg-slate-900 text-white rounded-2xl p-8 md:p-12 mb-8 border border-slate-800">
              <div className="max-w-3xl">
                <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-400 mb-3">
                  <ShieldCheck className="w-4 h-4" /> End-to-End Encrypted Negotiation & Escrow
                </div>
                <h1 className="text-3xl md:text-4xl font-bold tracking-tight leading-tight mb-4">
                  Hire verified Nigerian artisans & specialists with milestone escrow.
                </h1>
                <p className="text-slate-300 text-sm md:text-base mb-6 leading-relaxed">
                  Chat privately with end-to-end encryption to agree on custom project pricing, then lock funds safely in escrow across 19 currencies until delivery is approved.
                </p>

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

            {loadingServices ? (
              <div className="text-center py-20 text-sm text-slate-500">Loading verified specialists...</div>
            ) : filteredServices.length === 0 ? (
              <div className="bg-white border border-stone-200 rounded-xl p-12 text-center">
                <p className="text-slate-700 font-medium mb-2">No services match your filter yet.</p>
                <button
                  onClick={() => setActiveTab('auth')}
                  className="bg-emerald-900 text-white text-xs font-semibold px-4 py-2 rounded-lg mt-2"
                >
                  Register as a Verified Seller
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {filteredServices.map((srv) => (
                  <article
                    key={srv.id}
                    className="bg-white border border-stone-200 rounded-xl overflow-hidden flex flex-col justify-between hover:border-emerald-800/40 transition"
                  >
                    <div>
                      {/* 16:9 Widescreen Gig Cover Image */}
                      <div className="aspect-video w-full bg-stone-200 overflow-hidden border-b border-stone-100">
                        {srv.cover_image_url ? (
                          <img
                            src={srv.cover_image_url}
                            alt={srv.title}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-xs text-slate-400">
                            16:9 Service Preview
                          </div>
                        )}
                      </div>

                      <div className="p-5">
                        <div className="flex items-center gap-3 mb-3">
                          <img
                            src={srv.profiles?.avatar_url}
                            alt={srv.profiles?.full_name}
                            className="w-9 h-9 rounded-full object-cover border border-stone-200 bg-stone-100"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <h3 className="text-xs font-semibold text-slate-900 truncate">
                                {srv.profiles?.full_name}
                              </h3>
                              {srv.profiles?.is_identity_verified && (
                                <UserCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                              )}
                            </div>
                            <div className="flex items-center gap-2 text-[11px] text-slate-500">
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
                        <h2 className="text-base font-bold text-slate-900 mb-1.5 leading-snug">
                          {srv.title}
                        </h2>
                        <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                          {srv.description}
                        </p>
                      </div>
                    </div>

                    <div className="px-5 py-4 border-t border-stone-100 flex items-center justify-between gap-2 bg-stone-50/50">
                      <div>
                        <span className="text-[11px] text-slate-400 block">Starting rate</span>
                        <span className="text-sm font-bold text-slate-900">
                          {formatCurrency(srv.price_ngn, currency)}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => openNegotiationChat(srv)}
                          title="End-to-End Encrypted Chat & Price Negotiation"
                          className="inline-flex items-center gap-1 border border-stone-300 bg-white hover:bg-stone-100 text-slate-800 text-xs font-semibold px-2.5 py-2 rounded-lg transition"
                        >
                          <MessageSquareLock className="w-3.5 h-3.5 text-emerald-800" /> Chat
                        </button>
                        <button
                          onClick={() => {
                            setHireCustomPriceNgn(null);
                            setHireModalService(srv);
                          }}
                          className="inline-flex items-center gap-1 bg-slate-900 hover:bg-emerald-900 text-white text-xs font-semibold px-3 py-2 rounded-lg transition"
                        >
                          Hire <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </>
        )}

        {/* END-TO-END ENCRYPTED NEGOTIATION CHAT */}
        {activeTab === 'chat' && session && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 bg-white border border-stone-200 rounded-2xl overflow-hidden min-h-[560px]">
            {/* Thread Sidebar */}
            <div className="border-r border-stone-200 bg-stone-50 p-4">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-900 mb-4">
                <MessageSquareLock className="w-4 h-4" /> E2EE Conversations
              </div>

              {threads.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No chats yet. Click <strong>Chat</strong> on any service to negotiate pricing privately.
                </p>
              ) : (
                <div className="space-y-2">
                  {threads.map((t) => {
                    const peer = t.buyer_id === session.user.id ? t.seller : t.buyer;
                    const selected = activeThread?.id === t.id;
                    return (
                      <button
                        key={t.id}
                        onClick={() => setActiveThread(t)}
                        className={`w-full text-left p-3 rounded-xl border transition ${
                          selected
                            ? 'bg-white border-emerald-800 shadow-sm'
                            : 'bg-white/60 border-stone-200 hover:bg-white'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <img
                            src={peer?.avatar_url || 'https://placehold.co/40x40'}
                            alt={peer?.full_name}
                            className="w-9 h-9 rounded-full object-cover border border-stone-200"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold text-slate-900 truncate">{peer?.full_name}</p>
                            <p className="text-[11px] text-slate-500 truncate">{t.services?.title}</p>
                            <p className="text-[11px] font-semibold text-emerald-800 mt-0.5">
                              Agreed: {formatCurrency(t.agreed_price_ngn || t.services?.price_ngn, currency)}
                            </p>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Active Chat Window */}
            <div className="md:col-span-2 flex flex-col justify-between">
              {!activeThread ? (
                <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-500">
                  <MessageSquareLock className="w-8 h-8 text-emerald-800 mb-2" />
                  <p className="text-sm font-semibold text-slate-800">Select a conversation</p>
                  <p className="text-xs max-w-xs mt-1">
                    Messages are encrypted on your device with ECDH P-256 + AES-GCM before reaching the database.
                  </p>
                </div>
              ) : (
                <>
                  {/* Chat Header with Agreed Price & Instant Escrow Checkout */}
                  <div className="p-4 border-b border-stone-200 flex flex-wrap items-center justify-between gap-3 bg-white">
                    <div>
                      <div className="flex items-center gap-1.5 text-[11px] text-emerald-800 font-semibold">
                        <Lock className="w-3 h-3" /> End-to-End Encrypted (AES-GCM-256)
                      </div>
                      <h3 className="text-sm font-bold text-slate-900">{activeThread.services?.title}</h3>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="text-right">
                        <span className="text-[10px] uppercase tracking-wider text-slate-400 block">
                          Agreed Price
                        </span>
                        <span className="text-sm font-bold text-emerald-900">
                          {formatCurrency(
                            activeThread.agreed_price_ngn || activeThread.services?.price_ngn,
                            currency
                          )}
                        </span>
                      </div>

                      {activeThread.buyer_id === session.user.id && (
                        <button
                          onClick={() => {
                            setHireCustomPriceNgn(
                              activeThread.agreed_price_ngn || activeThread.services?.price_ngn
                            );
                            setHireModalService({
                              ...activeThread.services,
                              seller_id: activeThread.seller_id,
                              city: 'Agreed via Chat',
                              profiles: activeThread.seller,
                            });
                          }}
                          className="bg-emerald-900 hover:bg-emerald-800 text-white text-xs font-semibold px-3.5 py-2 rounded-lg"
                        >
                          Lock Agreed Price in Escrow
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Decrypted Message Feed */}
                  <div className="flex-1 p-4 overflow-y-auto space-y-3 max-h-[380px] bg-stone-50/40">
                    {decryptedMessages.map((m) => {
                      const mine = m.sender_id === session.user.id;
                      return (
                        <div
                          key={m.id}
                          className={`flex flex-col max-w-[80%] ${
                            mine ? 'ml-auto items-end' : 'mr-auto items-start'
                          }`}
                        >
                          <div
                            className={`rounded-2xl px-4 py-2.5 text-xs leading-relaxed ${
                              mine
                                ? 'bg-emerald-900 text-white'
                                : 'bg-white border border-stone-200 text-slate-800'
                            }`}
                          >
                            <p>{m.plaintext}</p>

                            {m.proposed_price_ngn && (
                              <div
                                className={`mt-2 pt-2 border-t flex items-center justify-between gap-3 ${
                                  mine ? 'border-emerald-700' : 'border-stone-200'
                                }`}
                              >
                                <div>
                                  <span className="text-[10px] uppercase opacity-75 block">
                                    Price Proposal
                                  </span>
                                  <span className="text-sm font-bold">
                                    {formatCurrency(m.proposed_price_ngn, currency)}
                                  </span>
                                </div>

                                {m.is_offer_accepted ? (
                                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-emerald-100 text-emerald-950">
                                    ✓ Accepted
                                  </span>
                                ) : (
                                  !mine && (
                                    <button
                                      type="button"
                                      onClick={() => handleAcceptPriceOffer(m)}
                                      className="bg-amber-400 hover:bg-amber-300 text-slate-950 text-[11px] font-bold px-2.5 py-1 rounded"
                                    >
                                      Accept Price
                                    </button>
                                  )
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                    <div ref={chatBottomRef} />
                  </div>

                  {/* Message & Custom Offer Composer */}
                  <form onSubmit={handleSendEncryptedMessage} className="p-3 border-t border-stone-200 bg-white">
                    {showOfferBox && (
                      <div className="mb-2 flex items-center gap-2 bg-amber-50 border border-amber-200 p-2 rounded-lg">
                        <Handshake className="w-4 h-4 text-amber-800 shrink-0" />
                        <input
                          type="number"
                          min={500}
                          value={offerInputNgn}
                          onChange={(e) => setOfferInputNgn(e.target.value)}
                          placeholder="Enter proposed rate in NGN (₦)..."
                          className="flex-1 bg-white border border-amber-300 rounded px-2.5 py-1 text-xs"
                        />
                      </div>
                    )}

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setShowOfferBox(!showOfferBox)}
                        className="px-2.5 py-2 rounded-lg border border-stone-300 text-xs font-semibold text-slate-700 hover:bg-stone-100"
                        title="Propose Custom Price"
                      >
                        ₦ Offer
                      </button>
                      <input
                        type="text"
                        value={chatInput}
                        onChange={(e) => setChatInput(e.target.value)}
                        placeholder="Write an end-to-end encrypted message..."
                        className="flex-1 border border-stone-300 rounded-lg px-3 py-2 text-xs focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={sendingMsg}
                        className="bg-emerald-900 hover:bg-emerald-800 text-white px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <Send className="w-3.5 h-3.5" /> Send
                      </button>
                    </div>
                  </form>
                </>
              )}
            </div>
          </div>
        )}

        {/* SELLER STUDIO WITH 16:9 GIG IMAGE UPLOAD */}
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
              {/* 16:9 Gig Cover Image Uploader */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Service Cover Image (16:9 Widescreen Required)
                </label>
                <div className="aspect-video w-full rounded-xl border-2 border-dashed border-stone-300 bg-stone-50 overflow-hidden flex flex-col items-center justify-center relative">
                  {gigImagePreview ? (
                    <img
                      src={gigImagePreview}
                      alt="16:9 Gig Preview"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="text-center p-4">
                      <ImageIcon className="w-7 h-7 text-slate-400 mx-auto mb-1.5" />
                      <p className="text-xs font-medium text-slate-600">
                        Upload a photo of your past work (automatically framed to 16:9)
                      </p>
                    </div>
                  )}
                  <label className="absolute bottom-3 right-3 cursor-pointer bg-slate-900 hover:bg-emerald-900 text-white text-xs font-semibold px-3 py-1.5 rounded-lg shadow">
                    {gigImagePreview ? 'Change 16:9 Image' : 'Select 16:9 Image'}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleGigImageSelect}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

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
                  placeholder="Detail what is included, materials provided, and deliverables..."
                  className="w-full border border-stone-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={publishingGig}
                className="inline-flex items-center gap-2 bg-emerald-900 hover:bg-emerald-800 text-white text-sm font-semibold px-5 py-2.5 rounded-lg disabled:opacity-50"
              >
                <Plus className="w-4 h-4" /> {publishingGig ? 'Uploading 16:9 Image & Publishing...' : 'Publish Service Listing'}
              </button>
            </form>
          </div>
        )}

        {/* USER-SCOPED ESCROW VAULT (Shows ONLY contracts belonging to current buyer/seller) */}
        {activeTab === 'escrow' && session && (
          <div className="max-w-4xl mx-auto">
            <div className="mb-6">
              <h2 className="text-xl font-bold text-slate-900">My Escrow Contracts</h2>
              <p className="text-xs text-slate-500">
                Private view showing only escrow payments where you are the buyer or seller.
              </p>
            </div>

            {myOrders.length === 0 ? (
              <div className="bg-white border border-stone-200 rounded-xl p-10 text-center text-sm text-slate-500">
                You have no active escrow contracts yet.
              </div>
            ) : (
              <div className="space-y-4">
                {myOrders.map((ord) => {
                  const isBuyer = ord.buyer_id === session.user.id;
                  const isSeller = ord.seller_id === session.user.id;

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
                            onClick={() => updateEscrowStatus(ord.id, 'DELIVERED', false)}
                            className="bg-slate-900 text-white text-xs font-semibold px-3.5 py-2 rounded-lg"
                          >
                            Mark Work Delivered
                          </button>
                        )}

                        {isBuyer && (ord.status === 'FUNDED_IN_ESCROW' || ord.status === 'DELIVERED') && (
                          <button
                            onClick={() => updateEscrowStatus(ord.id, 'RELEASED', false)}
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

        {/* MODERATOR-ONLY ESCROW DESK (Strictly visible to omoopeola1@gmail.com) */}
        {activeTab === 'moderator' && isModerator && (
          <div className="max-w-5xl mx-auto">
            <div className="mb-6 bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-amber-950 flex items-center gap-2">
                  <ShieldAlert className="w-5 h-5 text-amber-800" /> Moderator Escrow Desk
                </h2>
                <p className="text-xs text-amber-900">
                  Authorized Moderator: <strong>{MODERATOR_EMAIL}</strong>. You can release or resolve any held platform escrow transaction.
                </p>
              </div>
            </div>

            <div className="space-y-3">
              {moderatorOrders.map((ord) => (
                <div
                  key={ord.id}
                  className="bg-white border border-stone-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-xs font-bold uppercase px-2 py-0.5 rounded bg-slate-100 text-slate-800">
                        {ord.status.replace(/_/g, ' ')}
                      </span>
                      <span className="text-xs text-slate-500">
                        Buyer: {ord.buyer?.full_name} ({ord.buyer?.email}) → Seller: {ord.seller?.full_name} ({ord.seller?.email})
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-slate-900">{ord.services?.title}</h3>
                    <p className="text-xs text-slate-600 mt-0.5">{ord.requirements}</p>
                  </div>

                  <div className="flex items-center gap-3">
                    <span className="text-base font-bold text-slate-900">
                      {formatCurrency(ord.amount_ngn, currency)}
                    </span>
                    {ord.status !== 'RELEASED' && (
                      <button
                        onClick={() => updateEscrowStatus(ord.id, 'RELEASED', true)}
                        className="bg-emerald-900 hover:bg-emerald-800 text-white text-xs font-semibold px-3.5 py-2 rounded-lg"
                      >
                        Moderator Release Payout
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* AUTH & PORTRAIT VERIFICATION VIEW */}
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
                        Upload a clear portrait of yourself. Duplicate images are blocked platform-wide.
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
      </main>

      {/* ESCROW CHECKOUT MODAL */}
      {hireModalService && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 border border-stone-200">
            <div className="flex items-center gap-2 text-emerald-900 text-xs font-bold uppercase tracking-wider mb-2">
              <Lock className="w-3.5 h-3.5" /> Protected Escrow Deposit
            </div>
            <h3 className="text-lg font-bold text-slate-900 mb-1">{hireModalService.title}</h3>
            <p className="text-xs text-slate-500 mb-4">
              Specialist: {hireModalService.profiles?.full_name}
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
                  placeholder="Describe your job requirements, address/landmark, or agreed scope..."
                  className="w-full border border-stone-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>

              <div className="bg-stone-50 p-3 rounded-lg border border-stone-200 flex items-center justify-between">
                <span className="text-xs text-slate-600">Escrow Lock Amount ({currency})</span>
                <span className="text-base font-bold text-slate-900">
                  {formatCurrency(hireCustomPriceNgn ?? hireModalService.price_ngn, currency)}
                </span>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setHireModalService(null);
                    setHireCustomPriceNgn(null);
                  }}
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
