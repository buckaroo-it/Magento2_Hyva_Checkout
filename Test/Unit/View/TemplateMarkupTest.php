<?php

declare(strict_types=1);

namespace Buckaroo\HyvaCheckout\Test\Unit\View;

use PHPUnit\Framework\TestCase;
use RecursiveDirectoryIterator;
use RecursiveIteratorIterator;

/**
 * Templates are rendered inside the Hyvä Checkout layout, so a stray closing tag closes
 * one of the checkout's own containers and pushes the order summary out of its column.
 */
class TemplateMarkupTest extends TestCase
{
    private const TEMPLATE_DIR = 'view/frontend/templates';

    /**
     * @dataProvider templateProvider
     */
    public function testDivTagsAreBalanced(string $relativePath): void
    {
        $markup = (string)file_get_contents(self::moduleRoot() . '/' . $relativePath);

        $opening = preg_match_all('/<div(?=[\s>\/])/i', $markup);
        $closing = preg_match_all('/<\/div\s*>/i', $markup);

        self::assertSame(
            $opening,
            $closing,
            sprintf('%s opens %d <div> tags but closes %d.', $relativePath, $opening, $closing)
        );
    }

    public function testRivertyTemplateIsCovered(): void
    {
        self::assertArrayHasKey(
            self::TEMPLATE_DIR . '/component/payment/method/afterpay20.phtml',
            self::templateProvider()
        );
    }

    /**
     * @return array<string, array{string}>
     */
    public static function templateProvider(): array
    {
        $root = self::moduleRoot();
        $iterator = new RecursiveIteratorIterator(
            new RecursiveDirectoryIterator($root . '/' . self::TEMPLATE_DIR, RecursiveDirectoryIterator::SKIP_DOTS)
        );

        $templates = [];
        foreach ($iterator as $file) {
            if ($file->getExtension() !== 'phtml') {
                continue;
            }
            $relativePath = substr($file->getPathname(), strlen($root) + 1);
            $templates[$relativePath] = [$relativePath];
        }
        ksort($templates);

        return $templates;
    }

    private static function moduleRoot(): string
    {
        return dirname(__DIR__, 3);
    }
}
