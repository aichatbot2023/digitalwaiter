import express from 'express';
const app = express();
app.get('/', (req, res) => res.send('Milky Backend OK'));
app.get('/api/menu', (req, res) => res.json({ restaurant: null, items: [] }));
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log('✅ Backend running on ' + PORT));
