function addLogoAndLink() {

	if (window.localStorage.token === undefined && document.querySelector('form')) {
		let epLogo = document.createElement('a');
		epLogo.setAttribute("class", "ep-logo");
		epLogo.setAttribute("href", "https://www.endpointdev.com/");
		document.querySelector('form').insertAdjacentElement('afterbegin', epLogo);

		let tosLink = document.createElement('div');
		tosLink.setAttribute("class", "ep-tos-link");
		tosLink.innerHTML = "Please read our <a href='/ep-content/terms-of-service.html'>Terms of Service</a> and <a href='/ep-content/privacy-policy.html'>Privacy Policy</a>.";
		document.querySelector('form').insertAdjacentElement('beforeend', tosLink);

		let contactUsLink = document.createElement('div');
		contactUsLink.setAttribute("class", "ep-tos-link");
		contactUsLink.innerHTML = "<a href='https://www.endpointdev.com/contact/'>Contact us</a>";
		document.querySelector('form').insertAdjacentElement('beforeend', contactUsLink);
	} else {
		setTimeout(addLogoAndLink, 500)
	}
}

if (window.localStorage.token === undefined) {
	setTimeout(addLogoAndLink, 500)
}

function addContactUsLink() {

	if (window.localStorage.token !== undefined && document.querySelector('#sidebar>div>div:last-child')) {
		let contactUsLink = document.createElement('div');
		contactUsLink.setAttribute("class", "ep-tos-link px-2");
		contactUsLink.innerHTML = "<a class='flex items-center rounded-xl py-2.5 px-2.5 w-full hover:bg-gray-100 dark:hover:bg-gray-900 transition font-bold flex-wrap contact-us' href='https://www.endpointdev.com/contact/'>Contact us</a>";
		document.querySelector('#sidebar>div>div:last-child').insertAdjacentElement('beforebegin', contactUsLink);
	} else {
		setTimeout(addContactUsLink, 500)
	}
}

if (window.localStorage.token !== undefined) {
	setTimeout(addContactUsLink, 500)
}

function getActiveChatId() {
	const urlMatch = window.location.pathname.match(/\/c\/([^/]+)/);
	if (urlMatch) {
		return urlMatch[1];
	}

	const selectedSidebarItem = document.querySelector('#sidebar-chat-item.selected');
	if (selectedSidebarItem && selectedSidebarItem.getAttribute('href')) {
		const href = selectedSidebarItem.getAttribute('href');
		const match = href.match(/\/c\/([^/]+)/);
		if (match) {
			return match[1];
		}
	}

	return null;
}

// Global state for optimization
let currentModalShareId = null;
const shareOwnerCache = new Map(); // shareId -> { exists, isOwner, timestamp }
const CACHE_TTL = 10000; // 10 seconds
const deletedShareIds = new Set();

// Helper to close the Open WebUI share modal
const closeShareModal = () => {
	const modal = document.querySelector('.modal');
	if (!modal) return;

	// Reset current share ID since modal is closing
	currentModalShareId = null;

	// Strategy 1: Find the close button in the header
	const closeBtn = modal.querySelector('.flex.justify-between button');
	if (closeBtn) {
		closeBtn.click();
		return;
	}

	// Strategy 2: Find any button that looks like a close button (X)
	const buttons = modal.querySelectorAll('button');
	for (const btn of buttons) {
		if (btn.innerHTML.includes('<svg') || btn.textContent.includes('×')) {
			const rect = btn.getBoundingClientRect();
			const modalRect = modal.getBoundingClientRect();
			if (rect.top < modalRect.top + 100) {
				btn.click();
				return;
			}
		}
	}

	// Strategy 3: Click the backdrop
	modal.click();

	// Strategy 4: Escape key as fallback
	document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true }));
};

function getShareIdFromModal() {
	const modal = document.querySelector('.modal');
	if (!modal) {
		currentModalShareId = null;
		return null;
	}

	// If we already found it and the modal is still the same, return it
	if (currentModalShareId) {
		if (modal.innerHTML.includes(currentModalShareId)) {
			return currentModalShareId;
		}
	}

	// Try multiple selectors to find the share link
	const selectors = [
		'.modal a[href^="/s/"]',
		'a[href^="/s/"]',
		'[href*="/s/"]',
		'.modal input[value^="/s/"]',
		'input[value*="/s/"]'
	];

	for (const selector of selectors) {
		const element = modal.querySelector(selector);
		if (element) {
			let href = element.getAttribute('href') || element.value;
			if (href && href.includes('/s/')) {
				const shareId = href.split('/s/')[1]?.split(/[?#]/)[0];
				if (shareId) {
					currentModalShareId = shareId;
					return shareId;
				}
			}
		}
	}

	return null;
}

let cachedUser = null;

async function getCurrentUser() {
	if (cachedUser) return cachedUser;

	// 1. Try parsing user from localStorage directly (fastest)
	try {
		const userRaw = window.localStorage.getItem('user');
		if (userRaw) {
			const user = JSON.parse(userRaw);
			if (user?.id) {
				cachedUser = user;
				return cachedUser;
			}
		}
	} catch (_) {
		/* ignore parse errors */
	}

	const token = window.localStorage.getItem('token');
	if (!token) return null;

	// 2. Try the app-level store if it exists
	try {
		const svelteData = window.__SVELTEKIT_DATA__ || window.__SAPPER__ || null;
		if (svelteData?.data?.user?.id) {
			cachedUser = svelteData.data.user;
			return cachedUser;
		}
	} catch (_) {
		/* ignore */
	}

	// 3. Fallback: call the session API
	try {
		const response = await fetch('/api/v1/auths/', {
			headers: {
				'Authorization': `Bearer ${token}`,
				'Content-Type': 'application/json'
			}
		});
		if (response.ok) {
			const data = await response.json();
			if (data.id) {
				cachedUser = data;
				return data;
			}
		}
	} catch (error) {
		// Silent fail
	}

	// 4. Try /api/v1/users/user as backup
	try {
		const response = await fetch('/api/v1/users/user', {
			headers: {
				'Authorization': `Bearer ${token}`
			}
		});
		if (response.ok) {
			const data = await response.json();
			cachedUser = data;
			return data;
		}
	} catch (error) {
		// Silent fail
	}

	return null;
}

async function getCurrentUserId() {
	const user = await getCurrentUser();
	return user ? user.id : null;
}

// Check if the share exists in our local DB and if the current user owns it (or is admin)
async function checkLocalShareOwner(shareId) {
	if (!shareId) return { exists: false, isOwner: false };

	// Check cache
	const cached = shareOwnerCache.get(shareId);
	if (cached && (Date.now() - cached.timestamp < CACHE_TTL)) {
		return cached;
	}

	try {
		const user = await getCurrentUser();
		const userId = user ? user.id : null;
		const isAdmin = user ? (user.role === 'admin') : false;

		const response = await fetch(`/share/api/open_share_user/${encodeURIComponent(shareId)}`, {
			headers: {
				'X-User-Id': userId || ''
			}
		});

		if (response.status === 404) {
			const result = { exists: false, isOwner: false };
			shareOwnerCache.set(shareId, { ...result, timestamp: Date.now() });
			return result;
		}

		if (!response.ok) {
			return { exists: false, isOwner: false };
		}

		const data = await response.json();
		// Allow if user matches OR if user is admin
		const isOwner = (data.user_id === userId) || isAdmin;

		const result = { exists: true, isOwner };
		shareOwnerCache.set(shareId, { ...result, timestamp: Date.now() });
		return result;
	} catch (error) {
		return { exists: false, isOwner: false };
	}
}

async function openShare(shareId) {
	if (!shareId) {
		console.warn('[ep-content] Missing shareId for open share');
		return;
	}

	const btn = document.querySelector('.ep-open-share-btn');
	if (btn) btn.textContent = 'Sharing...';

	try {
		const chatId = getActiveChatId();
		if (!chatId) {
			throw new Error('No active chat ID found');
		}

		const token = window.localStorage.getItem('token');
		const chatRes = await fetch(`/api/v1/chats/${chatId}`, {
			headers: {
				'Authorization': `Bearer ${token}`
			}
		});

		if (!chatRes.ok) {
			throw new Error(`Failed to fetch chat data: ${chatRes.status}`);
		}

		const chatData = await chatRes.json();
		const userId = await getCurrentUserId();

		const response = await fetch(`/share/api/open_shares/${encodeURIComponent(shareId)}`, {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				'X-User-Id': userId || ''
			},
			body: JSON.stringify(chatData)
		});

		if (!response.ok) {
			throw new Error(`open_share failed with status ${response.status}`);
		}

		const data = await response.json();
		if (data.slug) {
			window.open(`/s/${data.slug}`, '_blank');
		}

		// Update cache immediately
		shareOwnerCache.set(shareId, { exists: true, isOwner: true, timestamp: Date.now() });

		// Remove from deleted set if it was there (re-shared)
		deletedShareIds.delete(shareId);

		console.log('[ep-content] open_share created', shareId);
		if (btn) {
			btn.textContent = 'Shared!';
			setTimeout(() => btn.textContent = 'Share Outside Open WebUI', 3000);
		}

		// Trigger visibility update immediately
		document.dispatchEvent(new CustomEvent('ep-share-updated', { detail: { shareId } }));

	} catch (error) {
		console.error('[ep-content] Failed to create open share', error);
		if (btn) {
			btn.textContent = 'Error!';
			setTimeout(() => btn.textContent = 'Share Outside Open WebUI', 3000);
		}
	}
}

async function deleteOpenShare(localShareId) {
	if (!localShareId) {
		return false;
	}

	try {
		const userId = await getCurrentUserId();
		const response = await fetch(`/share/api/open_shares/${encodeURIComponent(localShareId)}`, {
			method: 'DELETE',
			headers: {
				'X-User-Id': userId || ''
			}
		});

		if (!response.ok) {
			throw new Error(`open_share delete failed with status ${response.status}`);
		}

		// Update cache immediately
		shareOwnerCache.set(localShareId, { exists: false, isOwner: false, timestamp: Date.now() });
		deletedShareIds.add(localShareId);

		console.log('[ep-content] open_share deleted', localShareId);
		return true;
	} catch (error) {
		console.error('[ep-content] Failed to delete open share', error);
		return false;
	}
}

function enhanceShareModal() {
	const copyButton = document.getElementById('copy-and-share-chat-button');
	if (!copyButton) {
		// If modal closed, reset current share ID
		currentModalShareId = null;
		return;
	}

	// Check if our button already exists next to the copy button
	const buttonRow = copyButton.parentElement;
	if (!buttonRow) {
		return;
	}

	const existingOpenShareBtn = buttonRow.querySelector('.ep-open-share-btn');
	if (existingOpenShareBtn) {
		return;
	}

	const sharedStyle =
		'self-center flex items-center gap-1 px-3.5 py-2 text-sm font-medium bg-gray-100 hover:bg-gray-200 text-gray-800 dark:bg-gray-850 dark:text-white dark:hover:bg-gray-800 transition rounded-full';

	const openShareButton = document.createElement('button');
	openShareButton.type = 'button';
	openShareButton.className = `${sharedStyle} ep-open-share-btn`;
	openShareButton.textContent = 'Share Openly';
	openShareButton.addEventListener('click', async () => {
		// Intercept fetch to capture share ID from Open WebUI's API response
		const originalFetch = window.fetch;
		let capturedShareId = null;

		window.fetch = async function (...args) {
			const response = await originalFetch.apply(this, args);

			// Check if this is the share API call
			if (args[0] && args[0].includes('/share')) {
				const clonedResponse = response.clone();
				try {
					const data = await clonedResponse.json();
					if (data && data.id) {
						capturedShareId = data.id;
					}
				} catch (e) {
					// Ignore parse errors
				}
			}

			return response;
		};

		// Trigger native copy to ensure share is generated/updated
		copyButton.click();

		// Wait a bit for the API call to complete
		await new Promise(resolve => setTimeout(resolve, 1000));


		// Restore original fetch
		window.fetch = originalFetch;

		// Try to get share ID from captured API response first
		if (capturedShareId) {
			openShare(capturedShareId);
			return;
		}

		// Fallback: Wait for share ID to be detected in DOM
		let attempts = 0;
		const checkInterval = setInterval(() => {
			attempts++;
			const shareId = getShareIdFromModal();
			if (shareId) {
				clearInterval(checkInterval);
				openShare(shareId);
			} else if (attempts > 20) { // 4 seconds timeout
				clearInterval(checkInterval);
				// Silent fail - modal likely closed
			}
		}, 200);
	});

	const deleteShareButton = document.createElement('button');
	deleteShareButton.type = 'button';
	deleteShareButton.className = `${sharedStyle} ep-open-share-delete-btn`;
	deleteShareButton.textContent = 'Remove Open Share';
	deleteShareButton.disabled = true;
	deleteShareButton.style.display = 'none';

	deleteShareButton.addEventListener('click', async () => {
		if (confirm('Are you sure you want to delete this shared chat?')) {
			const shareId = getShareIdFromModal();

			const success = await deleteOpenShare(shareId);
			if (success) {
				deletedShareIds.add(shareId);

				// Close the main modal immediately
				closeShareModal();

				// Force hide and disable immediately
				deleteShareButton.style.display = 'none';
				deleteShareButton.disabled = true;

				// Show toast
				const toast = document.createElement('div');
				toast.className = 'fixed bottom-4 right-4 bg-green-600 text-white px-4 py-2 rounded shadow-lg';
				toast.style.zIndex = '2147483647';
				toast.textContent = 'Shared chat deleted successfully';
				document.body.appendChild(toast);
				setTimeout(() => toast.remove(), 3000);

				// Refresh list button visibility
				updateListButtonVisibility();
			} else {
				alert('Failed to delete share');
			}
		}
	});

	const listSharesButton = document.createElement('button');
	listSharesButton.type = 'button';
	listSharesButton.className = `${sharedStyle} ep-open-share-list-btn`;
	listSharesButton.textContent = 'Manage Open Shares';
	listSharesButton.style.display = 'none'; // Hidden by default

	listSharesButton.addEventListener('click', async () => {
		const userId = await getCurrentUserId();
		if (!userId) return;

		// Close the main share modal first
		closeShareModal();

		const res = await fetch(`/api/open_shares/user/${userId}`, {
			headers: { 'X-User-Id': userId }
		});

		if (!res.ok) {
			alert('Failed to fetch shared chats');
			return;
		}

		const shares = await res.json();
		showSharesListModal(shares);
	});

	// Insert the external share button to the left of the existing buttons
	buttonRow.insertAdjacentElement('afterbegin', openShareButton);

	// Place list button on the left, delete button on the right
	const extraRow = document.createElement('div');
	extraRow.className = 'flex gap-2 justify-between mt-2 flex-wrap w-full';
	extraRow.appendChild(listSharesButton);
	extraRow.appendChild(deleteShareButton);

	buttonRow.parentElement?.appendChild(extraRow);

	// Remove the dataset check since we check for the button element directly now
	// copyButton.dataset.epShareEnhanced = 'true';

	const updateListButtonVisibility = async () => {
		const userId = await getCurrentUserId();
		if (!userId) {
			listSharesButton.style.display = 'none';
			return;
		}

		try {
			const res = await fetch(`/api/open_shares/user/${userId}`, {
				headers: { 'X-User-Id': userId }
			});
			if (res.ok) {
				const shares = await res.json();
				listSharesButton.style.display = shares.length > 0 ? '' : 'none';
			}
		} catch (e) {
			console.warn('Failed to check user shares', e);
		}
	};

	const updateDeleteVisibility = async () => {
		const userId = await getCurrentUserId();
		const shareId = getShareIdFromModal();

		// If no shareId found (e.g. modal closed), just hide the delete button
		if (!shareId) {
			deleteShareButton.disabled = true;
			deleteShareButton.style.display = 'none';
			return;
		}

		// If we just deleted this specific share, don't show the button
		if (deletedShareIds.has(shareId)) {
			deleteShareButton.disabled = true;
			deleteShareButton.style.display = 'none';
			return;
		}

		if (!userId) {
			deleteShareButton.disabled = true;
			deleteShareButton.style.display = 'none';
			return;
		}

		const { exists, isOwner } = await checkLocalShareOwner(shareId);

		// If it doesn't exist (was deleted), don't show it
		if (!exists) {
			deleteShareButton.disabled = true;
			deleteShareButton.style.display = 'none';
			return;
		}

		const show = exists && isOwner;  // TODO (isOwner || isAdmin)
		deleteShareButton.disabled = !show;
		deleteShareButton.style.display = show ? '' : 'none';
	};

	updateDeleteVisibility();
	updateListButtonVisibility();

	// Re-check periodically while the modal is open
	// Only run if the button is still in the DOM
	const visibilityInterval = setInterval(() => {
		if (!document.body.contains(deleteShareButton)) {
			clearInterval(visibilityInterval);
			return;
		}
		updateDeleteVisibility();
		// Don't poll list visibility as often, maybe just on open and delete
	}, 2000);
}

function showSharesListModal(shares) {
	// Remove existing modal if any
	const existing = document.getElementById('ep-shares-list-modal');
	if (existing) existing.remove();

	const modalOverlay = document.createElement('div');
	modalOverlay.id = 'ep-shares-list-modal';
	// Use inline style for max z-index to override any framework styles
	modalOverlay.style.cssText = 'position: fixed; inset: 0; background-color: rgba(0,0,0,0.5); z-index: 2147483647; display: flex; align-items: center; justify-content: center; padding: 1rem;';

	const modalContent = document.createElement('div');
	modalContent.className = 'bg-white dark:bg-gray-900 rounded-xl shadow-2xl w-full max-w-md max-h-[80vh] flex flex-col overflow-hidden border border-gray-200 dark:border-gray-800 relative';

	const header = document.createElement('div');
	header.className = 'flex justify-between items-center p-4 border-b border-gray-200 dark:border-gray-800';
	header.innerHTML = '<h3 class="text-lg font-semibold text-gray-900 dark:text-white">Openly Shared Chats</h3>';

	const closeBtn = document.createElement('button');
	closeBtn.innerHTML = '&times;';
	closeBtn.className = 'text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 text-2xl leading-none';

	const closeModal = () => {
		modalOverlay.remove();
		document.removeEventListener('keydown', escListener);
	};

	closeBtn.onclick = closeModal;
	header.appendChild(closeBtn);

	const listContainer = document.createElement('div');
	listContainer.className = 'overflow-y-auto p-4 space-y-2';

	const calculateTimeLeft = (createdAt) => {
		const created = new Date(createdAt);
		const now = new Date();
		const expiresAt = new Date(created.getTime() + 7 * 24 * 60 * 60 * 1000); // 7 days  // TODO get env value for retention
		const diff = expiresAt - now;

		if (diff <= 0) return 'Expired';

		const days = Math.floor(diff / (1000 * 60 * 60 * 24));
		const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));

		if (days > 0) return `${days}d ${hours}h left`;
		return `${hours}h left`;
	};

	if (shares.length === 0) {
		listContainer.innerHTML = '<p class="text-center text-gray-500 dark:text-gray-400 py-4">No Open Shares found.</p>';
	} else {
		shares.forEach(share => {
			const item = document.createElement('div');
			item.className = 'flex items-center justify-between p-3 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition border border-gray-100 dark:border-gray-800 group';

			// Left side: Info (clickable to navigate)
			const infoDiv = document.createElement('div');
			infoDiv.className = 'flex-1 min-w-0 cursor-pointer mr-3';
			infoDiv.onclick = () => {
				const targetId = share.internal_id || share.chat_id;
				window.location.href = `/c/${targetId}`;
				closeModal();
			};

			const title = document.createElement('div');
			title.className = 'font-medium text-gray-900 dark:text-white truncate';
			title.textContent = share.title || 'Untitled Chat';

			const timeLeft = calculateTimeLeft(share.created_at);
			const meta = document.createElement('div');
			meta.className = 'text-xs text-gray-500 dark:text-gray-400 mt-1 flex items-center gap-2';
			meta.innerHTML = `
				<span>${new Date(share.created_at).toLocaleDateString()}</span>
				<span class="w-1 h-1 rounded-full bg-gray-300 dark:bg-gray-600"></span>
				<span class="${timeLeft === 'Expired' ? 'text-red-500' : 'text-green-600 dark:text-green-400'}">${timeLeft}</span>
			`;

			infoDiv.appendChild(title);
			infoDiv.appendChild(meta);

			// Right side: Actions
			const actionsDiv = document.createElement('div');
			actionsDiv.className = 'flex items-center gap-1';

			// Copy Button
			const copyBtn = document.createElement('button');
			copyBtn.className = 'p-2 text-gray-500 hover:text-blue-600 dark:text-gray-400 dark:hover:text-blue-400 transition rounded-full hover:bg-blue-50 dark:hover:bg-blue-900/30';
			copyBtn.title = 'Copy Link';
			copyBtn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path></svg>`;
			copyBtn.onclick = (e) => {
				e.stopPropagation();
				const shareUrl = `${window.location.origin}/s/${share.chat_id}`;
				navigator.clipboard.writeText(shareUrl).then(() => {
					const originalIcon = copyBtn.innerHTML;
					copyBtn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="text-green-500"><polyline points="20 6 9 17 4 12"></polyline></svg>`;
					setTimeout(() => copyBtn.innerHTML = originalIcon, 2000);
				});
			};

			// Delete Button
			const deleteBtn = document.createElement('button');
			deleteBtn.className = 'p-2 text-gray-500 hover:text-red-600 dark:text-gray-400 dark:hover:text-red-400 transition rounded-full hover:bg-red-50 dark:hover:bg-red-900/30';
			deleteBtn.title = 'Delete Share';
			deleteBtn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path><line x1="10" y1="11" x2="10" y2="17"></line><line x1="14" y1="11" x2="14" y2="17"></line></svg>`;
			deleteBtn.onclick = async (e) => {
				e.stopPropagation();
				if (confirm('Delete this shared link?')) {
					const success = await deleteOpenShare(share.chat_id);
					if (success) {
						deletedShareIds.add(share.chat_id);
						// Remove item from UI
						item.remove();
						// If list empty, show message
						if (listContainer.children.length === 0) {
							listContainer.innerHTML = '<p class="text-center text-gray-500 dark:text-gray-400 py-4">No shared chats found.</p>';
						}
						// Update main delete button visibility if we deleted the current chat
						// We need to trigger a check
						// But updateDeleteVisibility runs on interval, so it will pick it up
					} else {
						alert('Failed to delete share');
					}
				}
			};

			actionsDiv.appendChild(copyBtn);
			actionsDiv.appendChild(deleteBtn);

			item.appendChild(infoDiv);
			item.appendChild(actionsDiv);

			listContainer.appendChild(item);
		});
	}

	modalContent.appendChild(header);
	modalContent.appendChild(listContainer);
	modalOverlay.appendChild(modalContent);
	document.body.appendChild(modalOverlay);

	// Close on click outside
	modalOverlay.addEventListener('click', (e) => {
		if (e.target === modalOverlay) closeModal();
	});

	// Close on ESC
	const escListener = (e) => {
		if (e.key === 'Escape') closeModal();
	};
	document.addEventListener('keydown', escListener);
}

setInterval(enhanceShareModal, 1000);
