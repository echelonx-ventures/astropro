import type { MessageId } from './catalog';

/** Not checked by a native speaker yet, like the Hindi of the website. */
export const HINDI: Record<MessageId | 'layout', Record<string, string>> = {
  layout: { greeting: 'नमस्ते {firstName},', copy: 'अगर बटन काम न करे, तो यह पता खोलें:', footer: '© {year} {site}' },
  verify_email: {
    subject: 'अपना ईमेल पता पक्का करें',
    text: '{site} से जुड़ने के लिए धन्यवाद। कृपया पुष्टि करें कि यह आपका ईमेल पता है। अपॉइंटमेंट बुक करने के लिए यह ज़रूरी है।\n\nयह लिंक {hours} घंटे तक काम करेगा। अगर यह खाता आपने नहीं बनाया, तो इस ईमेल को अनदेखा करें।',
    button: 'ईमेल पता पक्का करें',
  },
  password_reset: {
    subject: 'अपना पासवर्ड बदलें',
    text: 'आपने {site} के अपने खाते के लिए नया पासवर्ड माँगा है।\n\nयह लिंक एक ही बार और ज़्यादा से ज़्यादा {hours} घंटे तक काम करेगा। अगर यह आपने नहीं माँगा, तो इस ईमेल को अनदेखा करें: आपका पासवर्ड वही रहेगा।',
    button: 'नया पासवर्ड चुनें',
  },
  sign_in_code: {
    subject: '{code} आपका कोड है',
    text: '{site} के लिए आपका कोड {code} है। यह {minutes} मिनट तक काम करेगा।\n\nइसे किसी को न बताएँ। अगर आपने यह कोड नहीं माँगा था, तो इस संदेश पर ध्यान न दें।',
  },
  welcome: {
    subject: '{site} में आपका स्वागत है!',
    text: 'आपका ईमेल पता पक्का हो गया है और आपका खाता तैयार है। अब आप सलाहकार ढूँढकर अपॉइंटमेंट बुक कर सकते हैं।',
    button: 'सलाहकार ढूँढें',
  },
  payment_received: {
    subject: 'भुगतान मिल गया',
    text: 'हमें आपका {amount} का भुगतान मिल गया है। आपका अपॉइंटमेंट {reference} पक्का हो गया है।',
    button: 'अपॉइंटमेंट देखें',
  },
  payment_refunded: { subject: 'रिफ़ंड भेजा गया', text: 'हमने {amount} लौटा दिए हैं। खाते में दिखने में कुछ दिन लग सकते हैं।' },
  appointment_reminder_24h: {
    subject: 'आपका अपॉइंटमेंट कल है',
    text: '{consultant} के साथ आपका अपॉइंटमेंट {time} शुरू होगा। आप उसके पेज से जुड़ सकते हैं।',
    button: 'अपॉइंटमेंट देखें',
  },
  appointment_reminder_1h: {
    subject: 'आपका अपॉइंटमेंट एक घंटे में शुरू होगा',
    text: '{consultant} के साथ आपका अपॉइंटमेंट {time} शुरू होगा। आप उसके पेज से जुड़ सकते हैं।',
    button: 'अपॉइंटमेंट देखें',
  },
  appointment_cancelled_by_consultant: {
    subject: 'आपके सलाहकार ने अपॉइंटमेंट रद्द किया',
    text: 'अपॉइंटमेंट {reference} रद्द हो गया। कारण: {reason}',
    button: 'अपॉइंटमेंट देखें',
  },
  appointment_cancelled_refund: {
    subject: 'आपके सलाहकार ने अपॉइंटमेंट रद्द किया',
    text: 'अपॉइंटमेंट {reference} रद्द हो गया। कारण: {reason}\n\nआपका पूरा पैसा लौटाया जा रहा है।',
    button: 'अपॉइंटमेंट देखें',
  },
  appointment_expired: {
    subject: 'आपकी बुकिंग का समय खत्म हो गया',
    text: 'अपॉइंटमेंट {reference} का भुगतान समय पर नहीं हुआ, इसलिए वह समय खोल दिया गया। आपसे कोई पैसा नहीं लिया गया। आप कभी भी फिर बुक कर सकते हैं।',
    button: 'सलाहकार ढूँढें',
  },
  appointment_completed: {
    subject: 'आपका परामर्श कैसा रहा?',
    text: 'अपॉइंटमेंट {reference} पूरा हो गया है। अब आप समीक्षा लिख सकते हैं।',
    button: 'समीक्षा लिखें',
  },
  appointment_no_show: {
    subject: 'आपको अनुपस्थित चिह्नित किया गया',
    text: 'आपके सलाहकार ने दर्ज किया कि आप अपॉइंटमेंट {reference} में नहीं आए। अगर यह गलत है, तो कृपया सहायता से संपर्क करें।',
    button: 'सहायता से संपर्क करें',
  },
  document_shared: {
    subject: 'आपके साथ एक दस्तावेज़ साझा किया गया',
    text: '{name} ने आपके साथ "{document}" साझा किया। यह आपको दस्तावेज़ में मिलेगा।',
    button: 'दस्तावेज़ खोलें',
  },
  new_message: { subject: 'नया संदेश', text: '{message}', button: 'संदेश खोलें' },
  appointment_confirmed: {
    subject: 'नया पक्का अपॉइंटमेंट',
    text: '{time} का अपॉइंटमेंट {reference} पक्का है।',
    button: 'अपॉइंटमेंट देखें',
  },
  appointment_cancelled: {
    subject: 'ग्राहक ने अपॉइंटमेंट रद्द किया',
    text: 'अपॉइंटमेंट {reference} रद्द हो गया। कारण: {reason}',
    button: 'अपॉइंटमेंट देखें',
  },
  appointment_rescheduled: {
    subject: 'अपॉइंटमेंट का समय बदला',
    text: 'ग्राहक ने अपॉइंटमेंट {reference} का समय बदल दिया है। नया समय: {time}',
    button: 'अपॉइंटमेंट देखें',
  },
  appointment_reminder_24h_consultant: {
    subject: 'कल आपका अपॉइंटमेंट है',
    text: 'अपॉइंटमेंट {reference} {time} शुरू होगा।',
    button: 'अपॉइंटमेंट देखें',
  },
  appointment_reminder_1h_consultant: {
    subject: 'एक घंटे में आपका अपॉइंटमेंट है',
    text: 'अपॉइंटमेंट {reference} {time} शुरू होगा।',
    button: 'अपॉइंटमेंट देखें',
  },
  review_created: { subject: 'नई समीक्षा मिली', text: 'एक ग्राहक ने आपको 5 में से {stars} सितारे दिए।', button: 'समीक्षाएँ पढ़ें' },
  consultant_verified: {
    subject: 'सलाहकार के रूप में आपका आवेदन स्वीकार हो गया',
    text: 'आपका प्रोफ़ाइल अब सूची में है और ग्राहक आपको बुक कर सकते हैं।',
    button: 'डैशबोर्ड खोलें',
  },
  consultant_rejected: {
    subject: 'सलाहकार के रूप में आपका आवेदन स्वीकार नहीं हुआ',
    text: 'कारण: {reason}\n\nआप अपना आवेदन सुधारकर फिर भेज सकते हैं।',
    button: 'आवेदन खोलें',
  },
  kyc_rejected: {
    subject: 'एक दस्तावेज़ फिर से भेजना होगा',
    text: 'आपका भेजा एक दस्तावेज़ हम स्वीकार नहीं कर सके। कारण: {reason}',
    button: 'फिर से भेजें',
  },
  payout_completed: {
    subject: 'भुगतान पूरा हुआ',
    text: 'आपका भुगतान {reference}, राशि {amount}, भेज दिया गया है।',
    button: 'कमाई देखें',
  },
  payout_cancelled: {
    subject: 'भुगतान रद्द हुआ',
    text: 'आपका भुगतान {reference}, राशि {amount}, रद्द हो गया। कारण: {reason}\n\nआप इसे फिर माँग सकते हैं।',
    button: 'कमाई देखें',
  },
};
