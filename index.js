const { Client, LocalAuth } = require('whatsapp-web.js');
const { google } = require('googleapis');
const qrcode = require('qrcode-terminal');
const http = require('http'); // <--- NEW: Required for Render

// --- 1. FAKE SERVER TO KEEP BOT ALIVE ON RENDER ---
const port = process.env.PORT || 3000;
const server = http.createServer((req, res) => {
    res.writeHead(200);
    res.end('This is the WhatsApp Bot Server!');
});
server.listen(port, () => {
    console.log(`Fake Server listening on port ${port}`);
});
// --------------------------------------------------

// --- CONFIGURATION ---
const TARGET_GROUPS = ['Internal Insights Group']; 
const KEYWORDS = ['groomed audit'];
const SPREADSHEET_ID = '1FJJQkWjT-Xm5WfPUPq4ATPKtosQ9SqzuaI9zc4yjzY4'; 

// --- GOOGLE AUTH ---
const auth = new google.auth.GoogleAuth({
    keyFile: './service_account.json',
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
});
const sheets = google.sheets({ version: 'v4', auth });

// --- CLIENT SETUP ---
const client = new Client({
    authStrategy: new LocalAuth(),
    puppeteer: {
        headless: true, // MUST BE TRUE for Render
        args: [
            '--no-sandbox',
            '--disable-setuid-sandbox',
            '--disable-dev-shm-usage', // Critical for free tier memory
            '--disable-accelerated-2d-canvas',
            '--no-first-run',
            '--no-zygote',
            '--single-process', 
            '--disable-gpu'
        ]
    }
});

client.on('qr', (qr) => {
    console.log('Scan QR Code:');
    qrcode.generate(qr, { small: true });
});

client.on('ready', () => {
    console.log('✅ BOT LIVE ON RENDER!');
});

client.on('message_create', async (msg) => {
    const chat = await msg.getChat();
    if (!TARGET_GROUPS.includes(chat.name)) return;

    const messageBody = msg.body.toLowerCase();
    const foundKeyword = KEYWORDS.find(word => messageBody.includes(word.toLowerCase()));
    if (!foundKeyword) return; 

    console.log(`   ✅ Report detected in "${chat.name}"`);
    
    try {
        let batchNo = '-', auditedHC = '-', groomedHC = '-', remarks = '-';
        const lines = msg.body.split('\n'); 

        lines.forEach(line => {
            const lowerLine = line.toLowerCase();
            if (lowerLine.includes('batch no')) batchNo = line.split(':')[1]?.trim() || '-';
            if (lowerLine.includes('audited hc')) auditedHC = line.split(':')[1]?.trim() || '-';
            if (lowerLine.includes('groomed hc')) groomedHC = line.split(':')[1]?.trim() || '-';
            if (lowerLine.includes('remarks')) remarks = line.split(':')[1]?.trim() || '-';
        });

        let senderName = "Unknown";
        if (msg.fromMe) {
            senderName = "Me (Bot Owner)"; 
        } else {
            if (msg._data && msg._data.notifyName) {
                senderName = msg._data.notifyName; 
            } else {
                const rawId = msg.author || msg.from;
                senderName = rawId.replace(/@c\.us/g, '').replace(/@g\.us/g, '').replace(/@lid/g, '');
            }
        }

        const date = new Date().toLocaleString('en-IN');

        await sheets.spreadsheets.values.append({
            spreadsheetId: SPREADSHEET_ID,
            range: 'Sheet1!A:G', 
            valueInputOption: 'USER_ENTERED',
            resource: { values: [[date, senderName, chat.name, batchNo, auditedHC, groomedHC, remarks]] },
        });
        console.log(`   📊 Saved Data`);

    } catch (error) {
        console.error('   🔥 Error:', error.message);
    }
});

client.initialize();