const FAP_TRANSFER_URL =
  "https://fap.fpt.edu.vn/Application/Create?applicationTypeId=896f9f01-814a-8d72-b71b-d709297ddbdd";

chrome.action.onClicked.addListener(async (tab) => {
  try {
    const reply = await chrome.tabs.sendMessage(tab.id, { type: "FAP_SWITCHER_TOGGLE" });
    if (reply?.ok) return;
  } catch {
    // No receiver outside FAP or on tabs opened before installation.
  }
  await chrome.tabs.create({ url: FAP_TRANSFER_URL });
});
