/**
 * Shared helpers for the Hyvä express buttons (Apple Pay, PayPal, iDEAL Fast Checkout).
 *
 * productSelection: the product form as express payments use it, checked with the same browser validation the
 * Add to Cart button runs and read at the moment the payment starts, so the request matches what the shopper
 * selected.
 *
 * processing: a full-page "payment is being processed" overlay, shown while the order is placed and until the
 * shopper is sent on. The order request can take a while when Buckaroo answers late; without it the page looks
 * frozen.
 *
 * Texts are translated in Buckaroo_HyvaCheckout::express/texts.phtml (window.BuckarooHyvaExpressTexts).
 */
(function (window, document) {
    'use strict';

    var FORM_ID = 'product_addtocart_form';
    var OVERLAY_ID = 'buckaroo-payment-processing';

    var DEFAULT_TEXTS = {
        processingTitle: 'Your payment is being processed.',
        processingNote: 'Please do not close or refresh this page.',
        noProductForm: 'Please select your product options and use Add to Cart.',
        invalidQty: 'Please enter a quantity greater than 0.'
    };

    function text(key) {
        var texts = window.BuckarooHyvaExpressTexts || {};
        return typeof texts[key] === 'string' && texts[key] !== '' ? texts[key] : DEFAULT_TEXTS[key];
    }

    /**
     * Show a message in Hyvä's page messages, or with the button's own error box when they are not available
     *
     * @param {string} message
     * @param {function(string)|undefined} fallback
     */
    function showError(message, fallback) {
        if (typeof window.dispatchMessages === 'function') {
            window.dispatchMessages([{ type: 'error', text: message }], 10000);
            return;
        }
        if (typeof fallback === 'function') {
            fallback(message);
        }
    }

    function productForm() {
        return document.getElementById(FORM_ID);
    }

    /**
     * Form fields as the browser submits them; file uploads cannot be sent with an express payment
     *
     * @param {HTMLFormElement} form
     * @returns {Array<Array<string>>}
     */
    function formFields(form) {
        var fields = [];
        new FormData(form).forEach(function (value, key) {
            if (typeof value === 'string') {
                fields.push([key, value]);
            }
        });
        return fields;
    }

    var productSelection = {
        /**
         * Run the Add to Cart validation of the product form; missing options and an invalid quantity are
         * marked at the fields. Without the product form there is nothing reliable to check or send, so the
         * express payment does not start.
         *
         * @param {function(string)} [fallback] shows the message when Hyvä's page messages are not available
         * @returns {boolean}
         */
        validate: function (fallback) {
            var form = productForm();

            if (!form) {
                showError(text('noProductForm'), fallback);
                return false;
            }

            // Hyvä renders the product options only once they scroll into view (x-defer); until then their
            // required fields are not in the form. Bring them into view, which renders them, and let the
            // shopper choose.
            var deferred = form.querySelector('[x-defer="intersect"][x-ignore]');
            if (deferred) {
                if (typeof deferred.scrollIntoView === 'function') {
                    deferred.scrollIntoView({ block: 'center' });
                }
                return false;
            }

            if (typeof form.checkValidity === 'function' && !form.checkValidity()) {
                if (typeof form.reportValidity === 'function') {
                    form.reportValidity();
                }
                return false;
            }

            var selection = productSelection.read();
            if (!selection.id) {
                showError(text('noProductForm'), fallback);
                return false;
            }
            if (!(parseFloat(selection.qty) > 0)) {
                showError(text('invalidQty'), fallback);
                return false;
            }

            return true;
        },

        /**
         * The product form as Magento submits it to add the product to the cart
         *
         * @returns {string}
         */
        serialize: function () {
            var form = productForm();
            return form ? new URLSearchParams(formFields(form)).toString() : '';
        },

        /**
         * @returns {{id: (string|null), qty: (string|number), selected_options: Object}}
         *          selected_options: attribute id => option id
         */
        read: function () {
            var selection = { id: null, qty: 1, selected_options: {} };
            var form = productForm();

            if (!form) {
                return selection;
            }

            formFields(form).forEach(function (field) {
                var name = field[0];
                var value = field[1];
                var match = /^super_attribute\[(\d+)\]$/.exec(name);

                if (match) {
                    if (value !== '') {
                        selection.selected_options[match[1]] = value;
                    }
                } else if (name === 'product') {
                    selection.id = value;
                } else if (name === 'qty' && value !== '') {
                    selection.qty = value;
                }
            });

            return selection;
        }
    };

    var processing = {
        /**
         * Show the overlay (once)
         */
        show: function () {
            if (document.getElementById(OVERLAY_ID) || !document.body) {
                return;
            }

            if (!document.getElementById(OVERLAY_ID + '-style')) {
                var style = document.createElement('style');
                style.id = OVERLAY_ID + '-style';
                style.textContent = '@keyframes buckaroo-payment-processing-spin { to { transform: rotate(360deg); } }';
                document.head.appendChild(style);
            }

            var overlay = document.createElement('div');
            overlay.id = OVERLAY_ID;
            overlay.setAttribute('role', 'status');
            overlay.setAttribute('aria-live', 'polite');
            overlay.style.cssText = 'position:fixed;top:0;right:0;bottom:0;left:0;z-index:100000;'
                + 'background:rgba(255,255,255,0.85);display:flex;flex-direction:column;align-items:center;'
                + 'justify-content:center;text-align:center;padding:20px;';

            var spinner = document.createElement('div');
            spinner.style.cssText = 'width:48px;height:48px;border:4px solid #ddd;border-top-color:#333;'
                + 'border-radius:50%;margin-bottom:16px;animation:buckaroo-payment-processing-spin 0.9s linear infinite;';

            var title = document.createElement('strong');
            title.style.fontSize = '18px';
            title.textContent = text('processingTitle');

            var note = document.createElement('span');
            note.style.marginTop = '6px';
            note.textContent = text('processingNote');

            overlay.appendChild(spinner);
            overlay.appendChild(title);
            overlay.appendChild(note);
            document.body.appendChild(overlay);
        },

        /**
         * Remove the overlay, for example when the order could not be placed
         */
        hide: function () {
            var overlay = document.getElementById(OVERLAY_ID);
            if (overlay && overlay.parentNode) {
                overlay.parentNode.removeChild(overlay);
            }
        }
    };

    // Coming back with the browser's back button restores the page from cache, overlay included
    window.addEventListener('pageshow', function (event) {
        if (event.persisted) {
            processing.hide();
        }
    });

    window.BuckarooHyvaExpress = {
        productSelection: productSelection,
        processing: processing
    };
})(window, document);
