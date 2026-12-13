import type { CollegeSettings, WebsiteConfig } from '../types/college';

export function buildDefaultWebsiteConfig(settings?: Partial<CollegeSettings>): WebsiteConfig {
  const collegeName = settings?.collegeName?.trim() || 'CampusLedger Institution';
  const session = settings?.academicSession?.trim() || '2026-2027';
  const principalName = settings?.principalName?.trim() || 'Principal';

  return {
    enabled: true,
    defaultLanguage: 'bn',
    themeColor: '#16277a',
    schoolCode: '',
    collegeCode: '',
    admissionButtonLabelEn: `Admission ${session.split('-')[0] || '2027'}`,
    admissionButtonLabelBn: `Admission ${session.split('-')[0] || '2027'}`,
    admissionNoticeTitleEn: `Online Admission Notice — Session ${session}`,
    admissionNoticeTitleBn: `ভর্তি বিজ্ঞপ্তি — শিক্ষাবর্ষ ${session}`,
    admissionNoticeBodyEn:
      'Applications are invited for admission across Science, Humanities, and Business Studies groups. Interested students and guardians are requested to contact the institution office with previous academic transcripts, 2 passport-size photographs, and birth registration copy.',
    admissionNoticeBodyBn:
      'বিজ্ঞান, মানবিক ও ব্যবসায় শিক্ষা শাখায় নতুন শিক্ষাবর্ষে ভর্তি কার্যক্রম শুরু হয়েছে। আগ্রহী শিক্ষার্থী ও অভিভাবকদের পূর্ববর্তী পরীক্ষার নম্বরপত্র, ২ কপি পাসপোর্ট সাইজের ছবি ও জন্মনিবন্ধন সনদসহ অফিস কক্ষে যোগাযোগ করার জন্য অনুরোধ করা যাচ্ছে।',
    heroSlides: [
      {
        id: 'slide_1',
        titleEn: `${collegeName} Main Campus`,
        titleBn: `${collegeName} মূল ক্যাম্পাস`,
        badgeEn: 'Continuity of Excellence in Heritage',
        badgeBn: 'ঐতিহ্যে উৎকর্ষের ধারাবাহিকতা',
        imageUrl: '',
      },
      {
        id: 'slide_2',
        titleEn: 'Modern Classrooms & Science Laboratories',
        titleBn: 'আধুনিক শ্রেণিকক্ষ ও বিজ্ঞান গবেষণাগার',
        badgeEn: 'Discipline, Knowledge & Moral Character',
        badgeBn: 'শৃঙ্খলা, জ্ঞান ও নৈতিক চরিত্র গঠন',
        imageUrl: '',
      },
    ],
    aboutTitleEn: `About ${collegeName}`,
    aboutTitleBn: `${collegeName} সম্পর্কে`,
    aboutBodyEn: `${collegeName} is committed to academic excellence, character building, and modern digital education. With dedicated faculty members, structured assessment systems, and disciplined campus life, we guide every learner toward higher achievement.`,
    aboutBodyBn: `${collegeName} মানসম্মত শিক্ষা, নৈতিক মূল্যবোধ এবং আধুনিক ডিজিটাল শিক্ষাব্যবস্থার সমন্বয়ে শিক্ষার্থীদের সুনাগরিক হিসেবে গড়ে তুলতে প্রতিশ্রুতিবদ্ধ। অভিজ্ঞ শিক্ষকমণ্ডলী, নিয়মিত মূল্যায়ন ও শৃঙ্খলাবদ্ধ পরিবেশের মাধ্যমে প্রতিটি শিক্ষার্থীর মেধা ও প্রতিভার বিকাশে আমরা নিরলসভাবে কাজ করে যাচ্ছি।`,
    aboutImageUrl: '',
    principalMessageTitleEn: "Principal's Message",
    principalMessageTitleBn: 'অধ্যক্ষের বাণী',
    principalMessageEn: `Welcome to ${collegeName}. Education is the foundation of enlightened citizenship. Together with parents and our dedicated teachers, we strive to nurture curiosity, integrity, and lifelong learning in every student. — ${principalName}`,
    principalMessageBn: `${collegeName}-এ স্বাগতম। সুশিক্ষা একটি আলোকিত জাতি গঠনের মূল ভিত্তি। অভিভাবক ও নিবেদিতপ্রাণ শিক্ষকমণ্ডলীর সম্মিলিত প্রচেষ্টায় আমরা প্রতিটি শিক্ষার্থীর মাঝে জ্ঞানপিপাসা, সততা ও সৃজনশীল নেতৃত্বের গুণাবলি বিকাশে সচেষ্ট। — ${principalName}`,
    principalPhotoUrl: '',
    dressCodeTitleEn: 'Institution Dress Code',
    dressCodeTitleBn: 'প্রতিষ্ঠানের নির্ধারিত পোশাকবিধি',
    dressCodeBodyEn:
      'All students must attend campus in neat and clean prescribed uniform with visible Student ID Card. Boys: White shirt, navy blue trousers, black shoes. Girls: White kameez/apron with navy blue salwar/cross-belt and black shoes.',
    dressCodeBodyBn:
      'সকল শিক্ষার্থীকে নির্ধারিত পরিচ্ছন্ন ইউনিফর্ম ও আইডি কার্ড পরিধান করে ক্যাম্পাসে উপস্থিত থাকতে হবে। ছাত্র: সাদা শার্ট, নেভি ব্লু প্যান্ট ও কালো জুতা। ছাত্রী: সাদা কামিজ/এপ্রোন, নেভি ব্লু সালোয়ার/ওড়না ও কালো জুতা।',
    academicCards: [
      {
        id: 'acad_1',
        titleEn: 'Science Division',
        titleBn: 'বিজ্ঞান বিভাগ',
        descriptionEn:
          'Physics, Chemistry, Biology, Higher Mathematics, and ICT with hands-on laboratory sessions.',
        descriptionBn:
          'পদার্থবিজ্ঞান, রসায়ন, জীববিজ্ঞান, উচ্চতর গণিত ও তথ্যপ্রযুক্তি বিষয়ে ব্যবহারিক ল্যাব সুবিধাসহ পাঠদান।',
      },
      {
        id: 'acad_2',
        titleEn: 'Business Studies',
        titleBn: 'ব্যবসায় শিক্ষা বিভাগ',
        descriptionEn:
          'Accounting, Finance, Management, and Economics oriented toward modern commerce and analytical skills.',
        descriptionBn:
          'হিসাববিজ্ঞান, ফিন্যান্স, ব্যবস্থাপনা ও অর্থনীতি বিষয়ে আধুনিক বাণিজ্যিক ও বিশ্লেষণমূলক দক্ষতা উন্নয়ন।',
      },
      {
        id: 'acad_3',
        titleEn: 'Humanities & Arts',
        titleBn: 'মানবিক বিভাগ',
        descriptionEn:
          'History, Civics, Economics, Islamic History, and Literature fostering critical inquiry and communication.',
        descriptionBn:
          'ইতিহাস, পৌরনীতি, অর্থনীতি ও সাহিত্য চর্চার মাধ্যমে শিক্ষার্থীদের বিশ্লেষণধর্মী ও সৃজনশীল বিকাশ।',
      },
    ],
    notices: [
      {
        id: 'wn_1',
        titleEn: `Admission Notice for Academic Session ${session}`,
        titleBn: `${session} শিক্ষাবর্ষে শিক্ষার্থীদের জন্য ভর্তি বিজ্ঞপ্তি`,
        detailsEn:
          'Admissions are open for all sections. Please collect the admission form from the administrative desk or contact the office phone number during office hours.',
        detailsBn:
          'সকল শ্রেণিতে নতুন শিক্ষাবর্ষের ভর্তি কার্যক্রম চলমান রয়েছে। অফিস চলাকালীন সময়ে প্রশাসনিক শাখা থেকে ভর্তি ফরম সংগ্রহ করার জন্য অনুরোধ করা যাচ্ছে।',
        date: new Date().toISOString().slice(0, 10),
        category: 'Admission',
        isTicker: true,
        isActive: true,
      },
      {
        id: 'wn_2',
        titleEn: 'Online Tuition Fee Payment & Digital Receipt Notice',
        titleBn: 'সকল শ্রেণির জন্য অনলাইন পেমেন্ট ও ডিজিটাল রসিদ নির্দেশাবলী',
        detailsEn:
          'Students can log into the Student Portal using their Student ID and registered mobile number to check dues, payment history, and print admit cards.',
        detailsBn:
          'শিক্ষার্থীরা স্টুডেন্ট পোর্টালে নিজ নিজ আইডি ও মোবাইল নম্বর দিয়ে লগইন করে বকেয়া ফি, পেমেন্ট রসিদ ও প্রবেশপত্র দেখতে ও প্রিন্ট করতে পারবে।',
        date: new Date().toISOString().slice(0, 10),
        category: 'Notice',
        isTicker: true,
        isActive: true,
      },
    ],
    gallery: [],
    contactOfficeHoursEn: 'Sunday – Thursday, 8:30 AM – 3:30 PM',
    contactOfficeHoursBn: 'রবিবার – বৃহস্পতিবার, সকাল ৮:৩০ – বিকাল ৩:৩০',
    footerNoteEn: `All rights reserved by ${collegeName}.`,
    footerNoteBn: `সর্বস্বত্ব সংরক্ষিত — ${collegeName}।`,
  };
}

export function resolveWebsiteConfig(settings?: Partial<CollegeSettings>): WebsiteConfig {
  const defaults = buildDefaultWebsiteConfig(settings);
  const saved = settings?.websiteConfig;
  if (!saved || typeof saved !== 'object') {
    return defaults;
  }

  return {
    ...defaults,
    ...saved,
    heroSlides:
      Array.isArray(saved.heroSlides) && saved.heroSlides.length > 0
        ? saved.heroSlides
        : defaults.heroSlides,
    academicCards:
      Array.isArray(saved.academicCards) && saved.academicCards.length > 0
        ? saved.academicCards
        : defaults.academicCards,
    notices: Array.isArray(saved.notices) ? saved.notices : defaults.notices,
    gallery: Array.isArray(saved.gallery) ? saved.gallery : defaults.gallery,
  };
}
