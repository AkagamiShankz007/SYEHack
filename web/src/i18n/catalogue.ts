export type UiLang = 'en' | 'hi' | 'kn' | 'ta' | 'te' | 'bn' | 'mr' | 'ml' | 'hinglish';

export interface VoiceProfile {
  lang: UiLang;
  label: string;
  bulbulVoiceId: string;
  scriptCode: string;
}

export const VOICE_PROFILES: Record<UiLang, VoiceProfile> = {
  en: { lang: 'en', label: 'English', bulbulVoiceId: 'shubh_en_narration', scriptCode: 'en-IN' },
  hi: { lang: 'hi', label: 'हिन्दी', bulbulVoiceId: 'roopa_hi_narration', scriptCode: 'hi-IN' },
  kn: { lang: 'kn', label: 'ಕನ್ನಡ', bulbulVoiceId: 'chaitra_kn_narration', scriptCode: 'kn-IN' },
  ta: { lang: 'ta', label: 'தமிழ்', bulbulVoiceId: 'gokul_ta_narration', scriptCode: 'ta-IN' },
  te: { lang: 'te', label: 'తెలుగు', bulbulVoiceId: 'kavitha_te_narration', scriptCode: 'te-IN' },
  bn: { lang: 'bn', label: 'বাংলা', bulbulVoiceId: 'roopa_bn_conversational', scriptCode: 'bn-IN' },
  mr: { lang: 'mr', label: 'मराठी', bulbulVoiceId: 'mrunal_mr_narration', scriptCode: 'mr-IN' },
  ml: { lang: 'ml', label: 'മലയാളം', bulbulVoiceId: 'shubh_enhi_ads', scriptCode: 'ml-IN' },
  hinglish: { lang: 'hinglish', label: 'Hinglish', bulbulVoiceId: 'shubh_enhi_companion', scriptCode: 'hi-Latn' },
};

export interface StringCatalogue {
  appName: string;
  tagline: string;
  langLabel: string;
  voiceReady: string;
  streakHeading: string;
  streakUnavailable: string;
  intakeFileTitle: string;
  intakeFileHint: string;
  intakeFileDrop: string;
  intakePasteTitle: string;
  intakePastePlaceholder: string;
  intakePasteAction: string;
  intakeUrlTitle: string;
  intakeUrlPlaceholder: string;
  intakeUrlAction: string;
  intakeCameraTitle: string;
  intakeCameraAction: string;
  intakeLiveScanAction: string;
  intakeCameraPending: string;
  intakeKindleTitle: string;
  intakeKindleHint: string;
  intakeKindleAction: string;
  intakeAudioTitle: string;
  intakeAudioFlagged: string;
  shelfTitle: string;
  shelfOpen: string;
  statusLoading: string;
  statusEmpty: string;
  statusReady: string;
  statusError: string;
  statusOffline: string;
  linesLabel: string;
  deduplicatedNote: string;
}

const EN: StringCatalogue = {
  appName: 'Kitaab Band',
  tagline: 'Read a little, close the book, tell it back.',
  langLabel: 'Language & voice',
  voiceReady: 'Voice ready',
  streakHeading: 'Daily reading',
  streakUnavailable: 'Habit server unreachable; local reading still works.',
  intakeFileTitle: 'Upload a book or file',
  intakeFileHint: 'EPUB, PDF, TXT, DOCX, DOC, MD, RTF, AZW3, AZW, MOBI',
  intakeFileDrop: 'Drop a file here or choose from device',
  intakePasteTitle: 'Paste text',
  intakePastePlaceholder: 'Paste a passage, essay, or chapter...',
  intakePasteAction: 'Add text',
  intakeUrlTitle: 'Import URL or arXiv',
  intakeUrlPlaceholder: 'https://arxiv.org/abs/...',
  intakeUrlAction: 'Fetch link',
  intakeCameraTitle: 'Photo & live scan',
  intakeCameraAction: 'Photo OCR',
  intakeLiveScanAction: 'Live scan',
  intakeCameraPending: 'Camera OCR & live scan arrive in the Dec 26 build (Sarvam Document AI).',
  intakeKindleTitle: 'Kindle clippings',
  intakeKindleHint: 'Import My Clippings.txt highlights',
  intakeKindleAction: 'Import clippings',
  intakeAudioTitle: 'Audiobook / lecture audio',
  intakeAudioFlagged: 'Stretch goal behind a feature flag — not enabled yet.',
  shelfTitle: 'Public-domain shelf',
  shelfOpen: 'Open book',
  statusLoading: 'Ingesting losslessly...',
  statusEmpty: 'Nothing added yet. Pick a book or paste text above.',
  statusReady: 'Ready to read',
  statusError: 'Could not ingest input',
  statusOffline: 'Offline — paste/local shelf remain available; URL fetch needs network.',
  linesLabel: 'lines',
  deduplicatedNote: 'Already stored — reused existing stable line IDs.',
};

const HI: StringCatalogue = {
  appName: 'किताब बंद',
  tagline: 'थोड़ा पढ़ें, किताब बंद करें, और याद किया हुआ सुनाएं।',
  langLabel: 'भाषा और आवाज़',
  voiceReady: 'आवाज़ तैयार',
  streakHeading: 'रोज़ का पठन',
  streakUnavailable: 'हैबिट सर्वर उपलब्ध नहीं; स्थानीय पठन चालू है।',
  intakeFileTitle: 'किताब या फ़ाइल अपलोड करें',
  intakeFileHint: 'EPUB, PDF, TXT, DOCX, DOC, MD, RTF, AZW3, AZW, MOBI',
  intakeFileDrop: 'फ़ाइल यहाँ छोड़ें या डिवाइस से चुनें',
  intakePasteTitle: 'टेक्स्ट पेस्ट करें',
  intakePastePlaceholder: 'कोई अनुच्छेद या अध्याय यहाँ पेस्ट करें...',
  intakePasteAction: 'टेक्स्ट जोड़ें',
  intakeUrlTitle: 'URL या arXiv जोड़ें',
  intakeUrlPlaceholder: 'https://arxiv.org/abs/...',
  intakeUrlAction: 'लिंक लाएं',
  intakeCameraTitle: 'फ़ोटो और लाइव स्कैन',
  intakeCameraAction: 'फ़ोटो OCR',
  intakeLiveScanAction: 'लाइव स्कैन',
  intakeCameraPending: 'कैमरा OCR और लाइव स्कैन 26 दिसम्बर बिल्ड में आएंगे (Sarvam Document AI)।',
  intakeKindleTitle: 'Kindle क्लिपिंग्स',
  intakeKindleHint: 'My Clippings.txt हाइलाइट आयात करें',
  intakeKindleAction: 'क्लिपिंग्स जोड़ें',
  intakeAudioTitle: 'ऑडियोबुक / लेक्चर ऑडियो',
  intakeAudioFlagged: 'फ़ीचर फ़्लैग के पीछे — अभी सक्रिय नहीं।',
  shelfTitle: 'पब्लिक-डोमेन शेल्फ़',
  shelfOpen: 'किताब खोलें',
  statusLoading: 'बिना डेटा खोए जोड़ रहे हैं...',
  statusEmpty: 'अभी कुछ नहीं जोड़ा गया। ऊपर से किताब चुनें या टेक्स्ट पेस्ट करें।',
  statusReady: 'पढ़ने के लिए तैयार',
  statusError: 'इनपुट जोड़ा नहीं जा सका',
  statusOffline: 'ऑफ़लाइन — पेस्ट और शेल्फ़ उपलब्ध हैं; URL के लिए नेटवर्क चाहिए।',
  linesLabel: 'पंक्तियाँ',
  deduplicatedNote: 'पहले से मौजूद — वही स्थिर लाइन आईडी उपयोग हुई।',
};

const KN: StringCatalogue = {
  appName: 'ಕಿತಾಬ್ ಬಂದ್',
  tagline: 'ಸ್ವಲ್ಪ ಓದಿ, ಪುಸ್ತಕ ಮುಚ್ಚಿ, ನೆನಪಿದ್ದನ್ನು ಹೇಳಿ.',
  langLabel: 'ಭಾಷೆ ಮತ್ತು ಧ್ವನಿ',
  voiceReady: 'ಧ್ವನಿ ಸಿದ್ಧ',
  streakHeading: 'ದೈನಂದಿನ ಓದು',
  streakUnavailable: 'ಹ್ಯಾಬಿಟ್ ಸರ್ವರ್ ಸಂಪರ್ಕದಲ್ಲಿಲ್ಲ; ಸ್ಥಳೀಯ ಓದು ಮುಂದುವರಿಯುತ್ತದೆ.',
  intakeFileTitle: 'ಪುಸ್ತಕ ಅಥವಾ ಫೈಲ್ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ',
  intakeFileHint: 'EPUB, PDF, TXT, DOCX, DOC, MD, RTF, AZW3, AZW, MOBI',
  intakeFileDrop: 'ಫೈಲ್ ಇಲ್ಲಿ ಹಾಕಿ ಅಥವಾ ಸಾಧನದಿಂದ ಆಯ್ಕೆಮಾಡಿ',
  intakePasteTitle: 'ಪಠ್ಯ ಅಂಟಿಸಿ',
  intakePastePlaceholder: 'ಅಧ್ಯಾಯ ಅಥವಾ ಪಠ್ಯವನ್ನು ಇಲ್ಲಿ ಅಂಟಿಸಿ...',
  intakePasteAction: 'ಪಠ್ಯ ಸೇರಿಸಿ',
  intakeUrlTitle: 'URL ಅಥವಾ arXiv ಸೇರಿಸಿ',
  intakeUrlPlaceholder: 'https://arxiv.org/abs/...',
  intakeUrlAction: 'ಲಿಂಕ್ ತರಿ',
  intakeCameraTitle: 'ಫೋಟೋ ಮತ್ತು ಲೈವ್ ಸ್ಕ್ಯಾನ್',
  intakeCameraAction: 'ಫೋಟೋ OCR',
  intakeLiveScanAction: 'ಲೈವ್ ಸ್ಕ್ಯಾನ್',
  intakeCameraPending: 'ಕ್ಯಾಮೆರಾ OCR ಮತ್ತು ಲೈವ್ ಸ್ಕ್ಯಾನ್ Dec 26 ಬಿಲ್ಡ್‌ನಲ್ಲಿ ಬರಲಿವೆ (Sarvam Document AI).',
  intakeKindleTitle: 'Kindle ಕ್ಲಿಪ್ಪಿಂಗ್ಸ್',
  intakeKindleHint: 'My Clippings.txt ಹೈಲೈಟ್ ಆಮದು ಮಾಡಿ',
  intakeKindleAction: 'ಕ್ಲಿಪ್ಪಿಂಗ್ಸ್ ಸೇರಿಸಿ',
  intakeAudioTitle: 'ಆಡಿಯೋಬುಕ್ / ಉಪನ್ಯಾಸ ಆಡಿಯೋ',
  intakeAudioFlagged: 'ಫೀಚರ್ ಫ್ಲಾಗ್‌ನಲ್ಲಿ — ಇನ್ನೂ ಸಕ್ರಿಯವಾಗಿಲ್ಲ.',
  shelfTitle: 'ಸಾರ್ವಜನಿಕ ಪುಸ್ತಕ ಶೆಲ್ಫ್',
  shelfOpen: 'ಪುಸ್ತಕ ತೆರೆಯಿರಿ',
  statusLoading: 'ನಷ್ಟವಿಲ್ಲದೆ ಸೇರಿಸಲಾಗುತ್ತಿದೆ...',
  statusEmpty: 'ಇನ್ನೂ ಏನೂ ಸೇರಿಸಿಲ್ಲ. ಮೇಲಿನಿಂದ ಪುಸ್ತಕ ಆರಿಸಿ ಅಥವಾ ಪಠ್ಯ ಅಂಟಿಸಿ.',
  statusReady: 'ಓದಲು ಸಿದ್ಧ',
  statusError: 'ಇನ್‌ಪುಟ್ ಸೇರಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ',
  statusOffline: 'ಆಫ್‌ಲೈನ್ — ಪೇಸ್ಟ್ ಮತ್ತು ಶೆಲ್ಫ್ ಲಭ್ಯ; URL ಗಾಗಿ ನೆಟ್‌ವರ್ಕ್ ಬೇಕು.',
  linesLabel: 'ಸಾಲುಗಳು',
  deduplicatedNote: 'ಈಗಾಗಲೇ ಇದೆ — ಅದೇ ಸ್ಥಿರ ಲೈನ್ ID ಬಳಸಲಾಗಿದೆ.',
};

const TA: StringCatalogue = {
  appName: 'கிதாப் பந்த்',
  tagline: 'கொஞ்சம் படியுங்கள், புத்தகத்தை மூடுங்கள், நினைவில் உள்ளதைச் சொல்லுங்கள்.',
  langLabel: 'மொழி மற்றும் குரல்',
  voiceReady: 'குரல் தயார்',
  streakHeading: 'தினசரி வாசிப்பு',
  streakUnavailable: 'ஹாபிட் சர்வர் கிடைக்கவில்லை; உள்ளூர் வாசிப்பு தொடரும்.',
  intakeFileTitle: 'புத்தகம் அல்லது கோப்பைப் பதிவேற்றவும்',
  intakeFileHint: 'EPUB, PDF, TXT, DOCX, DOC, MD, RTF, AZW3, AZW, MOBI',
  intakeFileDrop: 'கோப்பை இங்கே இடுங்கள் அல்லது தேர்ந்தெடுக்கவும்',
  intakePasteTitle: 'உரையை ஒட்டவும்',
  intakePastePlaceholder: 'ஒரு பகுதி அல்லது அத்தியாயத்தை இங்கே ஒட்டவும்...',
  intakePasteAction: 'உரை சேர்',
  intakeUrlTitle: 'URL அல்லது arXiv சேர்',
  intakeUrlPlaceholder: 'https://arxiv.org/abs/...',
  intakeUrlAction: 'இணைப்பைப் பெறு',
  intakeCameraTitle: 'புகைப்படம் மற்றும் நேரடி ஸ்கேன்',
  intakeCameraAction: 'புகைப்பட OCR',
  intakeLiveScanAction: 'நேரடி ஸ்கேன்',
  intakeCameraPending: 'கேமரா OCR மற்றும் நேரடி ஸ்கேன் Dec 26 பதிப்பில் வரும் (Sarvam Document AI).',
  intakeKindleTitle: 'Kindle குறிப்புகள்',
  intakeKindleHint: 'My Clippings.txt பதிவை இறக்குமதி செய்க',
  intakeKindleAction: 'குறிப்புகளைச் சேர்',
  intakeAudioTitle: 'ஆடியோபுக் / விரிவுரை ஆடியோ',
  intakeAudioFlagged: 'அம்சக் கொடியின் கீழ் — இன்னும் இயக்கப்படவில்லை.',
  shelfTitle: 'பொதுப் புத்தக அலமாரி',
  shelfOpen: 'புத்தகத்தைத் திற',
  statusLoading: 'இழப்பின்றிச் சேர்க்கிறது...',
  statusEmpty: 'இன்னும் எதுவும் சேர்க்கப்படவில்லை. புத்தகத்தைத் தேர்ந்தெடுக்கவும்.',
  statusReady: 'படிக்கத் தயார்',
  statusError: 'உள்ளீட்டைச் சேர்க்க முடியவில்லை',
  statusOffline: 'ஆஃப்லைன் — உரை ஒட்டுதல் மற்றும் அலமாரி செயல்படும்.',
  linesLabel: 'வரிகள்',
  deduplicatedNote: 'ஏற்கனவே உள்ளது — பழைய நிலையான வரி ID பயன்படுத்தப்பட்டது.',
};

const TE: StringCatalogue = {
  appName: 'కితాబ్ బంద్',
  tagline: 'కొంచెం చదవండి, పుస్తకం మూయండి, గుర్తున్నది చెప్పండి.',
  langLabel: 'భాష మరియు స్వరం',
  voiceReady: 'స్వరం సిద్ధం',
  streakHeading: 'రోజువారీ పఠనం',
  streakUnavailable: 'హ్యాబిట్ సర్వర్ అందుబాటులో లేదు; స్థానిక పఠనం కొనసాగుతుంది.',
  intakeFileTitle: 'పుస్తకం లేదా ఫైల్ అప్‌లోడ్ చేయండి',
  intakeFileHint: 'EPUB, PDF, TXT, DOCX, DOC, MD, RTF, AZW3, AZW, MOBI',
  intakeFileDrop: 'ఫైల్ ఇక్కడ ఉంచండి లేదా పరికరం నుండి ఎంచుకోండి',
  intakePasteTitle: 'పాఠ్యం అతికించండి',
  intakePastePlaceholder: 'అధ్యాయం లేదా భాగాన్ని ఇక్కడ అతికించండి...',
  intakePasteAction: 'పాఠ్యం జోడించు',
  intakeUrlTitle: 'URL లేదా arXiv దిగుమతి',
  intakeUrlPlaceholder: 'https://arxiv.org/abs/...',
  intakeUrlAction: 'లింక్ తెచ్చు',
  intakeCameraTitle: 'ఫోటో మరియు లైవ్ స్కాన్',
  intakeCameraAction: 'ఫోటో OCR',
  intakeLiveScanAction: 'లైవ్ స్కాన్',
  intakeCameraPending: 'కెమెరా OCR మరియు లైవ్ స్కాన్ Dec 26 బిల్డ్‌లో వస్తాయి (Sarvam Document AI).',
  intakeKindleTitle: 'Kindle క్లిప్పింగ్స్',
  intakeKindleHint: 'My Clippings.txt హైలైట్స్ దిగుమతి చేయండి',
  intakeKindleAction: 'క్లిప్పింగ్స్ జోడించు',
  intakeAudioTitle: 'ఆడియోబుక్ / ఉపన్యాస ఆడియో',
  intakeAudioFlagged: 'ఫీచర్ ఫ్లాగ్‌లో ఉంది — ఇంకా ఆన్ కాలేదు.',
  shelfTitle: 'పబ్లిక్-డొమైన్ షెల్ఫ్',
  shelfOpen: 'పుస్తకం తెరవండి',
  statusLoading: 'నష్టం లేకుండా జోడిస్తోంది...',
  statusEmpty: 'ఇంకా ఏమీ జోడించలేదు. పైనుండి పుస్తకం ఎంచుకోండి.',
  statusReady: 'చదవడానికి సిద్ధం',
  statusError: 'ఇన్‌పుట్ జోడించలేకపోయింది',
  statusOffline: 'ఆఫ్‌లైన్ — పేస్ట్ మరియు షెల్ఫ్ పనిచేస్తాయి.',
  linesLabel: 'వరుసలు',
  deduplicatedNote: 'ఇప్పటికే ఉంది — అదే స్థిర లైన్ ID ఉపయోగించబడింది.',
};

const BN: StringCatalogue = {
  appName: 'কিতাব বন্ধ',
  tagline: 'একটু পড়ুন, বই বন্ধ করুন, যা মনে আছে বলুন।',
  langLabel: 'ভাষা ও কণ্ঠস্বর',
  voiceReady: 'কণ্ঠ প্রস্তুত',
  streakHeading: 'দৈনিক পাঠ',
  streakUnavailable: 'হ্যাবিট সার্ভার পাওয়া যাচ্ছে না; স্থানীয় পাঠ চালু আছে।',
  intakeFileTitle: 'বই বা ফাইল আপলোড করুন',
  intakeFileHint: 'EPUB, PDF, TXT, DOCX, DOC, MD, RTF, AZW3, AZW, MOBI',
  intakeFileDrop: 'ফাইল এখানে ছাড়ুন বা ডিভাইস থেকে বাছুন',
  intakePasteTitle: 'লেখা পেস্ট করুন',
  intakePastePlaceholder: 'একটি অনুচ্ছেদ বা অধ্যায় পেস্ট করুন...',
  intakePasteAction: 'লেখা যোগ করুন',
  intakeUrlTitle: 'URL বা arXiv আনুন',
  intakeUrlPlaceholder: 'https://arxiv.org/abs/...',
  intakeUrlAction: 'লিঙ্ক আনুন',
  intakeCameraTitle: 'ছবি ও লাইভ স্ক্যান',
  intakeCameraAction: 'ছবি OCR',
  intakeLiveScanAction: 'লাইভ স্ক্যান',
  intakeCameraPending: 'ক্যামেরা OCR ও লাইভ স্ক্যান Dec 26 বিল্ডে আসবে (Sarvam Document AI)।',
  intakeKindleTitle: 'Kindle ক্লিপিংস',
  intakeKindleHint: 'My Clippings.txt হাইলাইট ইমপোর্ট করুন',
  intakeKindleAction: 'ক্লিপিংস যোগ করুন',
  intakeAudioTitle: 'অডিওবুক / লেকচার অডিও',
  intakeAudioFlagged: 'ফিচার ফ্ল্যাগের অধীনে — এখনো চালু হয়নি।',
  shelfTitle: 'পাবলিক-ডোমেইন তাক',
  shelfOpen: 'বই খুলুন',
  statusLoading: 'নিখুঁতভাবে যোগ হচ্ছে...',
  statusEmpty: 'এখনো কিছু যোগ হয়নি। উপর থেকে বই বাছুন বা লেখা পেস্ট করুন।',
  statusReady: 'পড়ার জন্য প্রস্তুত',
  statusError: 'ইনপুট যোগ করা যায়নি',
  statusOffline: 'অফলাইন — পেস্ট ও তাক চালু আছে; URL-এর জন্য নেটওয়ার্ক লাগবে।',
  linesLabel: 'লাইন',
  deduplicatedNote: 'আগেই সংরক্ষিত — একই স্থির লাইন ID ব্যবহার হয়েছে।',
};

const MR: StringCatalogue = {
  appName: 'किताब बंद',
  tagline: 'थोडं वाचा, पुस्तक बंद करा आणि लक्षात राहिलेलं सांगा.',
  langLabel: 'भाषा आणि आवाज',
  voiceReady: 'आवाज तयार',
  streakHeading: 'दैनिक वाचन',
  streakUnavailable: 'हॅबिट सर्व्हर उपलब्ध नाही; स्थानिक वाचन सुरू आहे.',
  intakeFileTitle: 'पुस्तक किंवा फाइल अपलोड करा',
  intakeFileHint: 'EPUB, PDF, TXT, DOCX, DOC, MD, RTF, AZW3, AZW, MOBI',
  intakeFileDrop: 'फाइल इथे टाका किंवा डिव्हाइसवरून निवडा',
  intakePasteTitle: 'मजकूर पेस्ट करा',
  intakePastePlaceholder: 'एखादा उतारा किंवा प्रकरण इथे पेस्ट करा...',
  intakePasteAction: 'मजकूर जोडा',
  intakeUrlTitle: 'URL किंवा arXiv आणा',
  intakeUrlPlaceholder: 'https://arxiv.org/abs/...',
  intakeUrlAction: 'लिंक आणा',
  intakeCameraTitle: 'फोटो आणि लाइव्ह स्कॅन',
  intakeCameraAction: 'फोटो OCR',
  intakeLiveScanAction: 'लाइव्ह स्कॅन',
  intakeCameraPending: 'कॅमेरा OCR आणि लाइव्ह स्कॅन Dec 26 बिल्डमध्ये येतील (Sarvam Document AI).',
  intakeKindleTitle: 'Kindle क्लिपिंग्स',
  intakeKindleHint: 'My Clippings.txt हायलाइट्स आयात करा',
  intakeKindleAction: 'क्लिपिंग्स जोडा',
  intakeAudioTitle: 'ऑडिओबुक / लेक्चर ऑडिओ',
  intakeAudioFlagged: 'फीचर फ्लॅगखाली — अद्याप सुरू नाही.',
  shelfTitle: 'पब्लिक-डोमेन शेल्फ',
  shelfOpen: 'पुस्तक उघडा',
  statusLoading: 'नुकसानीशिवाय जोडत आहे...',
  statusEmpty: 'अजून काही जोडलेले नाही. वरून पुस्तक निवडा किंवा मजकूर पेस्ट करा.',
  statusReady: 'वाचनासाठी तयार',
  statusError: 'इनपुट जोडता आले नाही',
  statusOffline: 'ऑफलाइन — पेस्ट आणि शेल्फ सुरू आहेत; URL साठी नेटवर्क हवे.',
  linesLabel: 'ओळी',
  deduplicatedNote: 'आधीच जतन आहे — तीच स्थिर ओळ ID वापरली गेली.',
};

const HINGLISH: StringCatalogue = {
  appName: 'Kitaab Band',
  tagline: 'Thoda padho, kitaab band karo, jo yaad hai wapas bolo.',
  langLabel: 'Bhasha aur voice',
  voiceReady: 'Voice ready',
  streakHeading: 'Daily reading',
  streakUnavailable: 'Habit server unreachable; local reading chalta rahega.',
  intakeFileTitle: 'Book ya file upload karo',
  intakeFileHint: 'EPUB, PDF, TXT, DOCX, DOC, MD, RTF, AZW3, AZW, MOBI',
  intakeFileDrop: 'File yahan drop karo ya device se select karo',
  intakePasteTitle: 'Text paste karo',
  intakePastePlaceholder: 'Koi passage, essay ya chapter paste karo...',
  intakePasteAction: 'Text add karo',
  intakeUrlTitle: 'URL ya arXiv import karo',
  intakeUrlPlaceholder: 'https://arxiv.org/abs/...',
  intakeUrlAction: 'Link fetch karo',
  intakeCameraTitle: 'Photo & live scan',
  intakeCameraAction: 'Photo OCR',
  intakeLiveScanAction: 'Live scan',
  intakeCameraPending: 'Camera OCR aur live scan Dec 26 build mein aayenge (Sarvam Document AI).',
  intakeKindleTitle: 'Kindle clippings',
  intakeKindleHint: 'My Clippings.txt highlights import karo',
  intakeKindleAction: 'Clippings import karo',
  intakeAudioTitle: 'Audiobook / lecture audio',
  intakeAudioFlagged: 'Feature flag ke peeche hai — abhi enabled nahi.',
  shelfTitle: 'Public-domain shelf',
  shelfOpen: 'Book kholo',
  statusLoading: 'Losslessly add ho raha hai...',
  statusEmpty: 'Abhi kuch add nahi hua. Book chuno ya text paste karo.',
  statusReady: 'Padhne ke liye ready',
  statusError: 'Input ingest nahi ho paaya',
  statusOffline: 'Offline — paste aur shelf chalenge; URL ke liye network chahiye.',
  linesLabel: 'lines',
  deduplicatedNote: 'Pehle se stored hai — wahi stable line IDs reuse hui.',
};

const ML: StringCatalogue = {
  appName: 'കിതാബ് ബന്ദ്',
  tagline: 'കുറച്ച് വായിക്കൂ, പുസ്തകം അടയ്ക്കൂ, ഓർമ്മയുള്ളത് പറയൂ.',
  langLabel: 'ഭാഷയും ശബ്ദവും',
  voiceReady: 'ശബ്ദം തയ്യാറാണ്',
  streakHeading: 'ദൈനംദിന വായന',
  streakUnavailable: 'ഹാബിറ്റ് സെർവർ ലഭ്യമല്ല; പ്രാദേശിക വായന തുടരാം.',
  intakeFileTitle: 'പുസ്തകമോ ഫയലോ അപ്‌ലോഡ് ചെയ്യുക',
  intakeFileHint: 'EPUB, PDF, TXT, DOCX, DOC, MD, RTF, AZW3, AZW, MOBI',
  intakeFileDrop: 'ഫയൽ ഇവിടെ ഇടുക അല്ലെങ്കിൽ ഉപകരണത്തിൽ നിന്ന് തിരഞ്ഞെടുക്കുക',
  intakePasteTitle: 'ടെക്സ്റ്റ് പേസ്റ്റ് ചെയ്യുക',
  intakePastePlaceholder: 'ഒരു ഭാഗമോ അധ്യായമോ ഇവിടെ പേസ്റ്റ് ചെയ്യുക...',
  intakePasteAction: 'ടെക്സ്റ്റ് ചേർക്കുക',
  intakeUrlTitle: 'URL അല്ലെങ്കിൽ arXiv ചേർക്കുക',
  intakeUrlPlaceholder: 'https://arxiv.org/abs/...',
  intakeUrlAction: 'ലിങ്ക് എടുക്കുക',
  intakeCameraTitle: 'ഫോട്ടോയും ലൈവ് സ്കാനും',
  intakeCameraAction: 'ഫോട്ടോ OCR',
  intakeLiveScanAction: 'ലൈവ് സ്കാൻ',
  intakeCameraPending: 'ക്യാമറ OCR ഉം ലൈവ് സ്കാനും Sarvam Document AI വഴി ലഭ്യമാണ്.',
  intakeKindleTitle: 'Kindle ക്ലിപ്പിംഗ്സ്',
  intakeKindleHint: 'My Clippings.txt ഹൈലൈറ്റുകൾ ഇംപോർട്ട് ചെയ്യുക',
  intakeKindleAction: 'ക്ലിപ്പിംഗ്സ് ചേർക്കുക',
  intakeAudioTitle: 'ഓഡിയോബുക്ക് / ലെക്ചർ ഓഡിയോ',
  intakeAudioFlagged: 'ഫീച്ചർ ഫ്ലാഗിന് കീഴിൽ — ഇതുവരെ സജീവമല്ല.',
  shelfTitle: 'പബ്ലിക്-ഡൊമെയ്ൻ ഷെൽഫ്',
  shelfOpen: 'പുസ്തകം തുറക്കുക',
  statusLoading: 'നഷ്ടമില്ലാതെ ചേർക്കുന്നു...',
  statusEmpty: 'ഇതുവരെ ഒന്നും ചേർത്തിട്ടില്ല. മുകളിൽ നിന്ന് ഒരു പുസ്തകം തിരഞ്ഞെടുക്കുക.',
  statusReady: 'വായിക്കാൻ തയ്യാർ',
  statusError: 'ഇൻപുട്ട് ചേർക്കാൻ കഴിഞ്ഞില്ല',
  statusOffline: 'ഓഫ്‌ലൈൻ — പേസ്റ്റും ഷെൽഫും ലഭ്യമാണ്; URL-ന് നെറ്റ്‌വർക്ക് വേണം.',
  linesLabel: 'വരികൾ',
  deduplicatedNote: 'ഇതിനകം ഉണ്ട് — അതേ സ്ഥിര ലൈൻ ID ഉപയോഗിച്ചു.',
};

export const CATALOGUE: Record<UiLang, StringCatalogue> = {
  en: EN,
  hi: HI,
  kn: KN,
  ta: TA,
  te: TE,
  bn: BN,
  mr: MR,
  ml: ML,
  hinglish: HINGLISH,
};

export const SUPPORTED_UI_LANGS: UiLang[] = [
  'en',
  'hi',
  'kn',
  'ta',
  'te',
  'bn',
  'mr',
  'ml',
  'hinglish',
];

export interface SwitchResult {
  lang: UiLang;
  strings: StringCatalogue;
  voice: VoiceProfile;
  switchMs: number;
}

/**
 * Synchronous UI language + Bulbul v4 voice switch helper (guaranteed < 1.5 s budget).
 */
export function switchLanguageAndVoice(lang: UiLang): SwitchResult {
  const start = performance.now();
  const safeLang: UiLang = lang in CATALOGUE ? lang : 'en';
  const strings = CATALOGUE[safeLang];
  const voice = VOICE_PROFILES[safeLang];
  const switchMs = Math.round((performance.now() - start) * 1000) / 1000;
  return { lang: safeLang, strings, voice, switchMs };
}
