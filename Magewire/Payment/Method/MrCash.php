<?php

declare(strict_types=1);

namespace Buckaroo\HyvaCheckout\Magewire\Payment\Method;

use Rakit\Validation\Validator;
use Magewirephp\Magewire\Component;
use Magento\Quote\Api\CartRepositoryInterface;
use Magento\Framework\Exception\LocalizedException;
use Magento\Checkout\Model\Session as SessionCheckout;
use Hyva\Checkout\Model\Magewire\Component\EvaluationInterface;
use Hyva\Checkout\Model\Magewire\Component\EvaluationResultFactory;
use Hyva\Checkout\Model\Magewire\Component\EvaluationResultInterface;
use Buckaroo\Magento2\Model\ConfigProvider\Method\Mrcash as MethodConfigProvider;

/**
 * Bancontact: the card details are entered in Buckaroo Hosted Fields when they are enabled,
 * otherwise the shopper is redirected to Buckaroo.
 */
class MrCash extends Component\Form implements EvaluationInterface
{
    /**
     * Checkout mode that makes the Magento 2 plugin pay the order with the Hosted Fields session
     */
    public const CHECKOUT_MODE_HOSTED_FIELDS = 'hosted_fields';

    public ?string $encriptedData = null;

    protected array $uncallables = ['getHostedFieldsSettings', 'showHostedFields'];

    protected SessionCheckout $sessionCheckout;

    protected CartRepositoryInterface $quoteRepository;

    protected MethodConfigProvider $methodConfigProvider;

    public function __construct(
        Validator $validator,
        SessionCheckout $sessionCheckout,
        CartRepositoryInterface $quoteRepository,
        MethodConfigProvider $methodConfigProvider
    ) {
        parent::__construct($validator);

        $this->sessionCheckout = $sessionCheckout;
        $this->quoteRepository = $quoteRepository;
        $this->methodConfigProvider = $methodConfigProvider;
    }

    /**
     * Store the Hosted Fields session the order is paid with
     */
    public function updatedEncryptedData(string $value): ?string
    {
        $value = empty($value) ? null : $value;
        try {
            $this->encriptedData = $value;
            $quote = $this->sessionCheckout->getQuote();
            $quote->getPayment()->setAdditionalInformation('customer_encrypteddata', $value);
            $quote->getPayment()->setAdditionalInformation('client_side_mode', self::CHECKOUT_MODE_HOSTED_FIELDS);

            $this->quoteRepository->save($quote);
        } catch (LocalizedException $exception) {
            $this->dispatchErrorMessage($exception->getMessage());
        }
        return $value;
    }

    public function evaluateCompletion(EvaluationResultFactory $resultFactory): EvaluationResultInterface
    {
        if ($this->encriptedData === null && $this->showHostedFields()) {
            return $resultFactory->createErrorMessageEvent()
                ->withCustomEvent('payment:method:error')
                ->withMessage('Please fill all required payment fields');
        }

        return $resultFactory->createSuccess();
    }

    /**
     * Whether the Bancontact card details are entered in the checkout through Hosted Fields
     *
     * A Magento 2 plugin without Bancontact Hosted Fields keeps the redirect to Buckaroo.
     */
    public function showHostedFields(): bool
    {
        if (!method_exists($this->methodConfigProvider, 'isHostedFieldsEnabled')) {
            return false;
        }

        return $this->methodConfigProvider->isHostedFieldsEnabled();
    }

    /**
     * Hosted Fields placeholders and styling from the Magento 2 plugin configuration
     * (Stores > Configuration > Payment Methods > Buckaroo > Bancontact), the same settings
     * the Magento 2 checkout uses. An empty value leaves the checkout default.
     *
     * @return array{placeholders: array<string, string>, styling: array<string, string>}
     */
    public function getHostedFieldsSettings(): array
    {
        if (!method_exists($this->methodConfigProvider, 'getHostedFieldsPlaceholders')) {
            return ['placeholders' => [], 'styling' => []];
        }

        return [
            'placeholders' => $this->methodConfigProvider->getHostedFieldsPlaceholders(),
            'styling'      => $this->methodConfigProvider->getHostedFieldsStyling(),
        ];
    }
}
