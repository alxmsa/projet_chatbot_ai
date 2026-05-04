// api.js — Phase 8 : Mini API Express
// Expose le chatbot via HTTP (sans streaming)

import 'dotenv/config';
import express from 'express';

const app = express();
app.use(express.json());

// ─────────────────────────────────────────────
//  PROVIDERS
// ─────────────────────────────────────────────

const PROVIDERS = {
  mistral: {
    url: 'https://api.mistral.ai/v1/chat/completions',
    key: process.env.MISTRAL_API_KEY,
    model: 'mistral-small-latest',
  },
  groq: {
    url: 'https://api.groq.com/openai/v1/chat/completions',
    key: process.env.GROQ_API_KEY,
    model: 'llama-3.3-70b-versatile',
  },
};

// ─────────────────────────────────────────────
//  HISTORIQUE (partagé pour toute la durée de vie du serveur)
// ─────────────────────────────────────────────

const sessionHistory = [
  {
    role: 'system',
    content:
      'Tu es un assistant utile et concis. Tu te souviens de tout ce qui a été dit dans cette conversation.',
  },
];

// ─────────────────────────────────────────────
//  GET /chat?q=<message>&provider=<nom>
// ─────────────────────────────────────────────

app.get('/chat', async (req, res) => {
  const { q, provider = 'mistral' } = req.query;

  if (!q || !q.trim()) {
    return res.status(400).json({ error: 'Paramètre "q" manquant ou vide.' });
  }

  const p = PROVIDERS[provider.toLowerCase()];
  if (!p) {
    return res.status(400).json({
      error: `Provider inconnu : "${provider}". Disponibles : ${Object.keys(PROVIDERS).join(', ')}`,
    });
  }
  if (!p.key) {
    return res.status(500).json({ error: `Clé API manquante pour le provider "${provider}".` });
  }

  // Ajouter le message user à l'historique
  sessionHistory.push({ role: 'user', content: q.trim() });

  try {
    const response = await fetch(p.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${p.key}`,
      },
      body: JSON.stringify({
        model: p.model,
        messages: sessionHistory,
        temperature: 0.7,
        // Pas de streaming ici — on veut une réponse JSON complète
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      sessionHistory.pop(); // on retire le message user si l'appel échoue
      return res.status(502).json({ error: `Erreur API : ${response.status} — ${errText}` });
    }

    const data = await response.json();
    const reply = data.choices[0].message.content;
    const tokens = data.usage?.total_tokens ?? null;

    // Ajouter la réponse assistant à l'historique
    sessionHistory.push({ role: 'assistant', content: reply });

    return res.json({
      reply,
      provider: `${provider} (${p.model})`,
      tokens,
      history_length: sessionHistory.length,
    });
  } catch (err) {
    sessionHistory.pop(); // nettoyage en cas d'erreur réseau
    return res.status(500).json({ error: err.message });
  }
});

// ─────────────────────────────────────────────
//  DELETE /history — réinitialiser la conversation
// ─────────────────────────────────────────────

app.delete('/history', (req, res) => {
  // Vider tout sauf le system prompt (index 0)
  sessionHistory.splice(1);
  return res.json({
    message: 'Historique réinitialisé.',
    history_length: sessionHistory.length,
  });
});

// ─────────────────────────────────────────────
//  GET /history — inspecter l'historique (bonus)
// ─────────────────────────────────────────────

app.get('/history', (req, res) => {
  return res.json({ history: sessionHistory, length: sessionHistory.length });
});

// ─────────────────────────────────────────────
//  DÉMARRAGE
// ─────────────────────────────────────────────

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`API chatbot démarrée sur http://localhost:${PORT}`);
  console.log('');
  console.log('Endpoints disponibles :');
  console.log(`  GET  http://localhost:${PORT}/chat?q=<message>&provider=mistral`);
  console.log(`  GET  http://localhost:${PORT}/chat?q=<message>&provider=groq`);
  console.log(`  GET  http://localhost:${PORT}/history`);
  console.log(`  DELETE http://localhost:${PORT}/history`);
  console.log('');
  console.log('Exemple :');
  console.log(`  curl "http://localhost:${PORT}/chat?q=Bonjour&provider=mistral"`);
});
