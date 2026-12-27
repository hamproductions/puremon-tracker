import CoreImage
import Foundation

let filter = CIFilter(name: "CIQRCodeGenerator")!
filter.setValue(CommandLine.arguments[1].data(using: .isoLatin1), forKey: "inputMessage")
filter.setValue("L", forKey: "inputCorrectionLevel")
let code = filter.outputImage!.transformed(by: .init(scaleX: 12, y: 12)).samplingNearest()
let space = CGColorSpace(name: CGColorSpace.sRGB)!
let png = CIContext().pngRepresentation(of: code, format: .RGBA8, colorSpace: space)!
FileHandle.standardOutput.write(png)
