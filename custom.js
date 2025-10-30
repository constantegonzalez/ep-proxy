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
