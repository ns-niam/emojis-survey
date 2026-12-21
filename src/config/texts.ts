/**
 * ALL PARTICIPANT-FACING INTERFACE TEXT, in Russian and English.
 *
 * Pick the language with LANGUAGE in survey.config.ts. Edit the wording here if needed.
 * (The 15 question texts themselves live in questions.ts and are NOT translated automatically.)
 */
export type Language = 'ru' | 'en';

export interface UiTexts {
  htmlLang: string;
  pageTitle: string;
  placeholderBanner: string;
  // Demographics
  surveyTitle: string;
  genderLabel: string;
  genderFemale: string;
  genderMale: string;
  genderOther: string;
  genderPreferNot: string;
  ageLabel: string;
  ageError: (min: number, max: number) => string;
  consentText: string;
  consentCheckbox: string;
  continueButton: string;
  // Instructions
  instructions: string;
  startButton: string;
  // Question screen
  progress: (n: number, total: number) => string;
  reminder: string;
  textRegion: string;
  emojiRegion: string;
  emojiSetLabel: string;
  emotionRegion: string;
  slotFilled: (n: number, emoji: string) => string;
  slotEmpty: (n: number) => string;
  slotEmptyWithSelection: string;
  emojiLabel: (n: number) => string;
  positive: string;
  negative: string;
  backButton: string;
  nextButton: string;
  finishButton: string;
  savingButton: string;
  retryButton: string;
  restartButton: string;
  restartConfirmation: string;
  restartError: string;
  // Errors
  incompleteError: string;
  serverNoResponse: string;
  unexpectedResponse: string;
  submitErrorText: string;
  errorDetails: string;
  unavailable: string;
  // Completion
  thanksTitle: string;
  thanksText: string;
}

export const TEXTS: Record<Language, UiTexts> = {
  ru: {
    htmlLang: 'ru',
    pageTitle: 'Опрос о повседневной коммуникации',
    placeholderBanner: 'Тестовая версия: тексты и набор эмодзи будут заменены.',
    surveyTitle: 'Опрос о повседневной коммуникации',
    genderLabel: 'Пол',
    genderFemale: 'Женский',
    genderMale: 'Мужской',
    genderOther: 'Другое',
    genderPreferNot: 'Предпочитаю не указывать',
    ageLabel: 'Возраст',
    ageError: (min, max) => `Укажите возраст числом от ${min} до ${max}.`,
    consentText:
      'Участие в опросе добровольное. Вы можете прекратить его в любой момент. Мы не собираем имена, адреса электронной почты, номера телефонов и другие данные, позволяющие установить вашу личность. Ответы будут использованы в анонимном виде исключительно для академического исследования.',
    consentCheckbox: 'Я ознакомился(-ась) с информацией и даю согласие на участие в исследовании',
    continueButton: 'Продолжить',
    instructions:
      'Дополните каждый текст эмодзи, которые вы бы использовали в реальной переписке. Для каждого выбранного эмодзи укажите, какой смысл вы в него вкладываете: позитивный или негативный.',
    startButton: 'Начать опрос',
    progress: (n, total) => `Вопрос ${n} из ${total}`,
    reminder: 'Перетащите эмодзи в пустое поле и укажите его эмоциональный смысл.',
    textRegion: 'Текст',
    emojiRegion: 'Эмодзи',
    emojiSetLabel: 'Набор эмодзи',
    emotionRegion: 'Эмоциональный смысл',
    slotFilled: (n, emoji) => `Поле ${n}: ${emoji}. Нажмите, чтобы убрать`,
    slotEmpty: (n) => `Пустое поле ${n}`,
    slotEmptyWithSelection: '. Нажмите, чтобы вставить выбранный эмодзи',
    emojiLabel: (n) => `Эмодзи ${n}`,
    positive: 'Позитивный',
    negative: 'Негативный',
    backButton: 'Назад',
    nextButton: 'Далее',
    finishButton: 'Завершить опрос',
    savingButton: 'Сохранение…',
    retryButton: 'Повторить отправку',
    restartButton: 'Начать заново',
    restartConfirmation: 'Начать новый опрос? Незавершённый прогресс на этом устройстве будет удалён. Уже отправленные ответы останутся в исследовании.',
    restartError: 'Не удалось очистить сохранённый прогресс. Попробуйте очистить данные сайта в настройках браузера.',
    incompleteError: 'Есть вопросы без ответа. Пожалуйста, заполните все поля.',
    serverNoResponse: 'Сервер не ответил.',
    unexpectedResponse: 'Неожиданный ответ сервера.',
    submitErrorText:
      'Не удалось сохранить ответы. Ваши ответы не потеряны — проверьте подключение к интернету и попробуйте ещё раз.',
    errorDetails: 'Подробности',
    unavailable: 'Опрос временно недоступен.',
    thanksTitle: 'Спасибо за участие!',
    thanksText: 'Ваши ответы успешно сохранены и будут использованы в анонимном виде для научного исследования.',
  },
  en: {
    htmlLang: 'en',
    pageTitle: 'Survey on everyday communication',
    placeholderBanner: 'Test version: the texts and the emoji set will be replaced.',
    surveyTitle: 'Survey on everyday communication',
    genderLabel: 'Gender',
    genderFemale: 'Female',
    genderMale: 'Male',
    genderOther: 'Other',
    genderPreferNot: 'Prefer not to say',
    ageLabel: 'Age',
    ageError: (min, max) => `Please enter your age as a number from ${min} to ${max}.`,
    consentText:
      'Participation in this survey is voluntary. You may stop at any time. We do not collect names, email addresses, phone numbers or any other information that could identify you. Your responses will be used anonymously and only for academic research.',
    consentCheckbox: 'I have read this information and agree to take part in the study',
    continueButton: 'Continue',
    instructions:
      'Complete each text with the emojis you would use in a real conversation. For each emoji you choose, indicate the meaning you intend it to have: positive or negative.',
    startButton: 'Start survey',
    progress: (n, total) => `Question ${n} of ${total}`,
    reminder: 'Drag an emoji into the empty field and indicate its emotional meaning.',
    textRegion: 'Text',
    emojiRegion: 'Emojis',
    emojiSetLabel: 'Emoji set',
    emotionRegion: 'Emotional meaning',
    slotFilled: (n, emoji) => `Field ${n}: ${emoji}. Tap to remove`,
    slotEmpty: (n) => `Empty field ${n}`,
    slotEmptyWithSelection: '. Tap to insert the selected emoji',
    emojiLabel: (n) => `Emoji ${n}`,
    positive: 'Positive',
    negative: 'Negative',
    backButton: 'Back',
    nextButton: 'Next',
    finishButton: 'Finish survey',
    savingButton: 'Saving…',
    retryButton: 'Try again',
    restartButton: 'Start over',
    restartConfirmation: 'Start a new survey? Any unfinished progress on this device will be cleared. Previously submitted responses will remain in the research dataset.',
    restartError: 'Could not clear the saved progress. Please clear this site’s data in your browser settings.',
    incompleteError: 'Some questions are not answered yet. Please complete all fields.',
    serverNoResponse: 'The server did not respond.',
    unexpectedResponse: 'Unexpected server response.',
    submitErrorText:
      'Your answers could not be saved. They have not been lost. Please check your internet connection and try again.',
    errorDetails: 'Details',
    unavailable: 'The survey is temporarily unavailable.',
    thanksTitle: 'Thank you for taking part!',
    thanksText: 'Your responses have been saved and will be used anonymously for academic research.',
  },
};
