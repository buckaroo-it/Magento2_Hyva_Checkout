/**
 * Buckaroo Magento 2 payment module (https://www.buckaroo.eu/)
 *
 * Copyright (c) Buckaroo B.V.
 * See LICENSE for license details.
 *
 * Support: support@buckaroo.nl
 *
 * @copyright Copyright (c) Buckaroo B.V.
 * @license   MIT
 */

// Hosted Fields SDK Integration for Hyva Checkout

/**
 * Create the Hosted Fields integration of one payment method.
 *
 * Every payment method has its own fields, token credentials and events, so the credit cards
 * and Bancontact never share a session.
 *
 * @param {Object} options
 * @param {String} options.eventPrefix   Prefix of the window events, e.g. "buckaroo-hosted-fields"
 * @param {Object} options.tokenParams   Extra parameters of the token request
 * @param {Object} options.fields        Hosted Fields to mount, keyed by field name
 *                                       (cardHolderName, cardNumber, expiryDate, cvc), each with the
 *                                       SDK mount method, wrapper, label and error element ids,
 *                                       the SDK field id, the placeholder setting and its default
 */
window.buckarooCreateHostedFields = function (options) {
    return {
        sdkClient: null,
        errorGate: null,
        tokenExpiresAt: null,
        oauthTokenError: '',
        paymentError: '',
        isPayButtonDisabled: false,
        service: null,
        encryptedCardData: null,

        /**
         * Send a window event of this payment method, e.g. "<prefix>-ready".
         */
        dispatch(name, detail) {
            window.dispatchEvent(new CustomEvent(options.eventPrefix + '-' + name, detail ? { detail } : undefined));
        },

        /**
         * Current storefront form key; the token endpoint rejects requests without it.
         */
        getFormKey() {
            if (typeof hyva !== 'undefined' && typeof hyva.getFormKey === 'function') {
                return hyva.getFormKey();
            }

            const match = document.cookie.match(/(?:^|; )form_key=([^;]*)/);
            return match ? decodeURIComponent(match[1]) : '';
        },

        /**
         * Retrieve OAuth token via AJAX.
         */
        async getOAuthToken() {
            try {
                const baseUrl = (window.BASE_URL || '/').replace(/\/?$/, '/');
                const body = new URLSearchParams();
                body.append('form_key', this.getFormKey());
                Object.keys(options.tokenParams || {}).forEach(name => {
                    body.append(name, options.tokenParams[name]);
                });

                const response = await fetch(baseUrl + 'buckaroo/credentialschecker/gettoken', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
                        'X-Requested-From': 'MagentoFrontend'
                    },
                    body: body.toString(),
                    credentials: 'same-origin'
                });

                const data = await response.json();

                if (data.error) {
                    this.oauthTokenError = "An error occurred, please try another payment method or try again later.";
                    return false;
                } else {
                    const accessToken = data.data.access_token;
                    const issuers = data.data.issuers;
                    const expiresIn = data.data.expires_in; // lifetime in seconds

                    this.tokenExpiresAt = Date.now() + expiresIn * 1000;
                    this.scheduleTokenRefresh(expiresIn);
                    await this.initHostedFields(accessToken, issuers);
                    return true;
                }
            } catch (error) {
                console.error('OAuth token error:', error);
                this.oauthTokenError = "An error occurred, please try another payment method or try again later.";
                return false;
            }
        },

        /**
         * Schedule token refresh before expiry, while the fields are still in the checkout.
         */
        scheduleTokenRefresh(expiresIn) {
            const refreshTime = Math.max(expiresIn * 1000 - 1000, 0);
            setTimeout(() => {
                if (!this.getWrappers().length) {
                    return;
                }
                this.resetHostedFields("We are refreshing the payment form, because the session has expired.");
            }, refreshTime);
        },

        /**
         * Wrapper elements of the Hosted Fields that are in the DOM.
         */
        getWrappers() {
            return Object.values(options.fields)
                .map(field => document.querySelector(field.wrapper))
                .filter(Boolean);
        },

        /**
         * Remove hosted field iframes from the DOM.
         */
        removeHostedFieldIframes() {
            this.getWrappers().forEach(element => {
                element.querySelectorAll('iframe').forEach(iframe => iframe.remove());
            });
        },

        /**
         * Unified function to reset hosted fields.
         * @param {String} [errorMsg] Optional error message to display.
         */
        async resetHostedFields(errorMsg = '') {
            this.removeHostedFieldIframes();

            if (this.errorGate) {
                this.errorGate.reset();
            }

            this.paymentError = errorMsg;
            await this.getOAuthToken();
            this.isPayButtonDisabled = false;

            // Trigger update for Alpine.js components
            this.dispatch('reset');
        },

        /**
         * Error element ids keyed by field name.
         */
        getErrorElementIds() {
            const ids = {};
            Object.keys(options.fields).forEach(name => {
                ids[name] = options.fields[name].error;
            });
            return ids;
        },

        /**
         * Initialize hosted fields using the OAuth token and issuers.
         */
        async initHostedFields(accessToken, issuers) {
            try {
                // Load the SDK if not already loaded
                if (!window.BuckarooHostedFieldsSdk) {
                    await this.loadHostedFieldsSDK();
                }

                this.sdkClient = new BuckarooHostedFieldsSdk.HFClient(accessToken);
                const locale = document.documentElement.lang;
                const languageCode = locale.split('_')[0];
                this.sdkClient.setLanguage(languageCode);
                this.sdkClient.setSupportedServices(issuers);

                const errorElementIds = this.getErrorElementIds();
                this.errorGate = window.BuckarooHostedFieldsErrorGate
                    ? window.BuckarooHostedFieldsErrorGate.createErrorGate({ errorElementIds })
                    : null;

                // Start the session and update the pay button state based on validation.
                await this.sdkClient.startSession((event) => {
                    if (this.errorGate) {
                        this.sdkClient.handleValidation(event);
                        this.errorGate.handle(event);
                    } else {
                        this.sdkClient.handleValidation(
                            event,
                            errorElementIds.cardHolderName,
                            errorElementIds.cardNumber,
                            errorElementIds.expiryDate,
                            errorElementIds.cvc
                        );
                    }

                    this.isPayButtonDisabled = !this.sdkClient.formIsValid();
                    this.service = this.sdkClient.getService();

                    // Trigger update for Alpine.js components
                    this.dispatch('validation', {
                        isValid: this.sdkClient.formIsValid(),
                        service: this.service
                    });
                });

                // Styling for hosted fields.
                const cardLogoStyling = {
                    height: "80%",
                    position: 'absolute',
                    border: '1px solid #d6d6d6',
                    borderRadius: "4px",
                    opacity: '1',
                    transition: 'all 0.3s ease',
                    right: '5px',
                    backgroundColor: 'inherit'
                };

                const settings = this.getSettings();
                const configuredStyling = settings.styling || {};
                const getStyleValue = (value, defaultValue) => {
                    return (typeof value === 'string' && value.trim() !== '') ? value : defaultValue;
                };

                const styling = {
                    fontSize: getStyleValue(configuredStyling.fontSize, "14px"),
                    fontStyle: "normal",
                    fontWeight: 400,
                    fontFamily: getStyleValue(configuredStyling.fontFamily, 'Open Sans, Helvetica Neue, Helvetica, Arial, sans-serif'),
                    textAlign: 'left',
                    textTransform: 'none',
                    background: getStyleValue(configuredStyling.backgroundColor, '#fefefe'),
                    color: getStyleValue(configuredStyling.textColor, '#333333'),
                    placeholderColor: getStyleValue(configuredStyling.placeholderColor, '#888888'),
                    borderRadius: getStyleValue(configuredStyling.borderRadius, '5px'),
                    padding: '8px 10px',
                    boxShadow: 'none',
                    transition: 'border-color 0.2s ease, box-shadow 0.2s ease',
                    cardLogoStyling: cardLogoStyling
                };

                // The field box (border, radius, background, side padding) is drawn by the wrapper,
                // because the input inside the iframe is as wide as the iframe plus its own border.
                this.styleWrappers({
                    borderColor: getStyleValue(configuredStyling.borderColor, ''),
                    borderRadius: styling.borderRadius,
                    background: styling.background
                });
                styling.border = 'none';
                styling.borderRadius = '0';

                const placeholders = settings.placeholders || {};

                // Mount hosted fields concurrently; the first field gets the focus.
                const mountPromises = Object.values(options.fields).map((field, index) => {
                    const mounted = this.sdkClient[field.mount](field.wrapper, {
                        id: field.id,
                        placeHolder: placeholders[field.placeholder] || field.defaultPlaceholder,
                        labelSelector: field.label,
                        baseStyling: styling
                    });

                    return index === 0 ? mounted.then(element => {
                        element.focus();
                        return element;
                    }) : mounted;
                });

                await Promise.all(mountPromises);

                // Trigger success event
                this.dispatch('ready');

            } catch (error) {
                console.error("Error initializing hosted fields:", error);
                this.paymentError = "Failed to initialize payment form. Please try again.";
            }
        },

        /**
         * Apply the configured border, radius and background to the Hosted Fields wrappers
         */
        styleWrappers(style) {
            this.getWrappers().forEach(wrapper => {
                wrapper.style.border = style.borderColor ? '1px solid ' + style.borderColor : '0';
                wrapper.style.borderRadius = style.borderRadius;
                wrapper.style.background = style.background;
            });
        },

        /**
         * Placeholders and styling configured in the Magento 2 plugin (set on the form by the template)
         */
        getSettings() {
            const wrapper = this.getWrappers()[0];
            const form = wrapper ? wrapper.closest('[data-buckaroo-hosted-fields-settings]') : null;
            if (!form) {
                return {};
            }

            try {
                return JSON.parse(form.dataset.buckarooHostedFieldsSettings) || {};
            } catch (e) {
                return {};
            }
        },

        /**
         * Load the Hosted Fields SDK
         */
        loadHostedFieldsSDK() {
            return new Promise((resolve, reject) => {
                if (window.BuckarooHostedFieldsSdk) {
                    resolve();
                    return;
                }

                const script = document.createElement('script');
                script.src = 'https://hostedfields-externalapi.prod-pci.buckaroo.io/v1/sdk';
                script.onload = resolve;
                script.onerror = reject;
                document.head.appendChild(script);
            });
        },

        /**
         * Process payment with hosted fields
         */
        async processPayment() {
            this.isPayButtonDisabled = true;

            if (this.errorGate) {
                this.errorGate.showAll();
            }

            // Check if the token has expired before processing payment.
            if (Date.now() > this.tokenExpiresAt) {
                await this.resetHostedFields("We are refreshing the payment form, because the session has expired.");
                this.paymentError = "Session expired, please try again.";
                this.isPayButtonDisabled = false;
                return null;
            }

            try {
                const paymentToken = await this.sdkClient.submitSession();
                if (!paymentToken) {
                    throw new Error("Failed to get encrypted card data.");
                }
                this.encryptedCardData = paymentToken;
                this.service = this.sdkClient.getService();

                return {
                    encryptedCardData: this.encryptedCardData,
                    service: this.service
                };
            } catch (error) {
                console.error('Payment processing error:', error);
                this.paymentError = "Payment processing failed. Please try again.";
                this.isPayButtonDisabled = false;
                return null;
            }
        }
    };
};

// Credit and debit cards
window.buckarooHostedFields = window.buckarooCreateHostedFields({
    eventPrefix: 'buckaroo-hosted-fields',
    tokenParams: {},
    fields: {
        cardHolderName: {
            mount: 'mountCardHolderName',
            wrapper: '#cc-name-wrapper',
            label: '#cc-name-label',
            error: 'cc-name-error',
            id: 'ccname',
            placeholder: 'cardholderName',
            defaultPlaceholder: 'John Doe'
        },
        cardNumber: {
            mount: 'mountCardNumber',
            wrapper: '#cc-number-wrapper',
            label: '#cc-number-label',
            error: 'cc-number-error',
            id: 'cc',
            placeholder: 'cardNumber',
            defaultPlaceholder: '555x xxxx xxxx xxxx'
        },
        expiryDate: {
            mount: 'mountExpiryDate',
            wrapper: '#cc-expiry-wrapper',
            label: '#cc-expiry-label',
            error: 'cc-expiry-error',
            id: 'expiry',
            placeholder: 'expiryDate',
            defaultPlaceholder: 'MM / YY'
        },
        cvc: {
            mount: 'mountCvc',
            wrapper: '#cc-cvc-wrapper',
            label: '#cc-cvc-label',
            error: 'cc-cvc-error',
            id: 'cvc',
            placeholder: 'cvc',
            defaultPlaceholder: '1234'
        }
    }
});

// Bancontact: its own Hosted Fields credentials, and no CVC on a Bancontact card
window.buckarooBancontactHostedFields = window.buckarooCreateHostedFields({
    eventPrefix: 'buckaroo-bancontact-hosted-fields',
    tokenParams: { payment_method: 'buckaroo_magento2_mrcash' },
    fields: {
        cardHolderName: {
            mount: 'mountCardHolderName',
            wrapper: '#bc-name-wrapper',
            label: '#bc-name-label',
            error: 'bc-name-error',
            id: 'bcname',
            placeholder: 'cardholderName',
            defaultPlaceholder: 'John Doe'
        },
        cardNumber: {
            mount: 'mountCardNumber',
            wrapper: '#bc-number-wrapper',
            label: '#bc-number-label',
            error: 'bc-number-error',
            id: 'bcnumber',
            placeholder: 'cardNumber',
            defaultPlaceholder: '6703 xxxx xxxx xxxx'
        },
        expiryDate: {
            mount: 'mountExpiryDate',
            wrapper: '#bc-expiry-wrapper',
            label: '#bc-expiry-label',
            error: 'bc-expiry-error',
            id: 'bcexpiry',
            placeholder: 'expiryDate',
            defaultPlaceholder: 'MM / YY'
        }
    }
});
